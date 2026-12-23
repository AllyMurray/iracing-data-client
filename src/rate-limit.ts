import {
  InMemoryResponsePacer,
  type AdaptiveRateLimitStore,
  type HttpClientObservabilityOptions,
  type HttpClientEventBase,
  type HttpClientRateLimitOptions,
  type HttpClientStores,
  type ResponsePacer,
} from '@http-client-toolkit/core';

/** Response pacing is independent of the optional local rate-limit store. */
export interface IRacingRateLimitOptions extends Omit<
  HttpClientRateLimitOptions,
  'store' | 'pacer' | 'throw' | 'resetFormat' | 'maxWaitTime'
> {
  /** Reject a blocked first attempt. Defaults to false (wait). Retries can still wait for server cooldowns. */
  throw?: boolean;
  /** Capacity wait per check in milliseconds (default 60,000). With pacer: false, store I/O can take longer. */
  maxWaitTime?: number;
  /** Interpret reset headers as epoch seconds by default, or auto-detect with pacer: false. */
  resetFormat?: NonNullable<HttpClientRateLimitOptions['resetFormat']>;
  /** Fraction of the total reserved by the built-in pacer, from 0 up to but excluding 1. Defaults to 0.1. */
  headroom?: number;
  /** Defaults to per-client pacing. Sharing a pacer does not share cooldowns. Set false to disable pacing. */
  pacer?: ResponsePacer | false;
}

/** The toolkit store contract supports both atomic window grants and legacy stores. */
export interface IRacingClientStores extends HttpClientStores {
  rateLimit?: AdaptiveRateLimitStore;
}

type Store = NonNullable<IRacingClientStores['rateLimit']>;

// Record the toolkit's absolute deadline synchronously. Its observability event
// is emitted only after persistence finishes, which may be too late for a send.
const cooldowns = new WeakMap<Store, Map<string, number>>();
function guardStore(source: Store, pacer: ResponsePacer, failFast: boolean) {
  const cooldown = cooldowns.get(source) ?? new Map<string, number>();
  cooldowns.set(source, cooldown);

  // A server cooldown, token refresh or pacing wait can outlast a local slot.
  // Reuse a charge only for this attempt and within the same store window.
  const current = (key: string) => admissions.get(pacer)?.get(key);
  const charged = (key: string) => (current(key)?.chargedUntil ?? 0) > Date.now();
  const store = {
    async acquire(key, priority) {
      if (charged(key)) return true;
      const attempt = current(key);
      if (!attempt) return false;
      attempt.inStore = true;
      try {
        if (source.acquireWithWindow) {
          const grant = await source.acquireWithWindow(key, priority);
          if (!grant) return false;
          const until = grant.resetTime.getTime();
          if (!Number.isFinite(until))
            throw new Error('Rate limit store returned an invalid reset time');
          attempt.chargedUntil = until;
          return true;
        }
        // Legacy stores only return a boolean. Snapshot before charging so a
        // delayed acknowledgement cannot silently extend the previous window.
        for (let read = 0; read < 2; read++) {
          const until = (await source.getStatus(key)).resetTime.getTime();
          if (current(key) !== attempt) return false;
          if (!(until > Date.now())) continue;
          if (source.acquire) {
            if (!(await source.acquire(key, priority))) return false;
          } else {
            if (!(await source.canProceed(key, priority)) || current(key) !== attempt) return false;
            if (until <= Date.now()) continue;
            await source.record(key, priority);
          }
          attempt.chargedUntil = until;
          return true;
        }
        throw new Error('Rate limit store returned an expired reset time');
      } finally {
        attempt.inStore = false;
      }
    },
    canProceed: source.canProceed.bind(source),
    record: source.record.bind(source),
    getStatus: source.getStatus.bind(source),
    reset: source.reset.bind(source),
    getWaitTime: source.getWaitTime.bind(source),
    async getCooldown(key) {
      // A contender must reach the fail-fast check without queuing behind
      // the current store write. The owner already checked the cooldown.
      if (failFast && current(key)?.inStore) return cooldown.get(key);
      const remote = await source.getCooldown?.(key);
      const local = cooldown.get(key) ?? 0;
      if (local <= Date.now()) {
        cooldown.delete(key);
        return remote;
      }
      return Math.max(remote ?? 0, local);
    },
    clearCooldown: source.clearCooldown?.bind(source),
    setResourceConfig: source.setResourceConfig?.bind(source),
    setCooldown(key, until) {
      const now = Date.now();
      for (const [id, deadline] of cooldown) if (deadline <= now) cooldown.delete(id);
      cooldown.set(key, Math.max(cooldown.get(key) ?? 0, until));
      return source.setCooldown?.(key, until) ?? Promise.resolve();
    },
  } satisfies AdaptiveRateLimitStore;
  async function renew(key: string) {
    if (await store.acquire(key, 'background')) {
      if (!charged(key)) throw new Error('Rate limit store returned an expired reset time');
      return 0;
    }
    return Math.max(1, await store.getWaitTime(key, 'background'));
  }
  return { store, cooldown, charged, renew };
}

// Correlate final admission with the toolkit's synchronous request:start event.
// Each GET has its own signal, even for concurrent requests to the same URL.
function trackRequests(events?: HttpClientObservabilityOptions) {
  const requests = new WeakMap<AbortSignal, HttpClientEventBase>();
  let scheduled: HttpClientEventBase | undefined;
  let starting: AbortSignal | undefined;
  function run<T>(get: (signal: AbortSignal) => Promise<T>) {
    const previous = starting;
    starting = new AbortController().signal;
    try {
      return get(starting);
    } finally {
      starting = previous;
    }
  }
  const observability: HttpClientObservabilityOptions = {
    ...events,
    onEvent(event) {
      if (event.type === 'request:start' && starting) requests.set(starting, event);
      scheduled =
        event.type === 'cache:revalidate' && event.phase === 'scheduled' ? event : undefined;
      return events?.onEvent?.(event);
    },
  };
  // The toolkit invokes the interceptor synchronously after scheduling a
  // background revalidation. Without a prepared request it has no GET signal.
  function captureBackground(url: string, init: RequestInit) {
    if (init.signal || scheduled?.url !== url) return;
    init.signal = new AbortController().signal;
    requests.set(init.signal, scheduled);
  }
  function notify(
    signal: AbortSignal | null | undefined,
    resourceKey: string,
    paced: boolean,
    waitMs: number,
    error?: Error,
    source: 'store' | 'serverCooldown' = 'serverCooldown',
  ) {
    const context = signal && requests.get(signal);
    if (!context || !events?.onEvent) return;
    const base = {
      clientName: context.clientName,
      requestId: context.requestId,
      url: context.url,
      method: context.method,
      resourceKey,
      timestamp: Date.now(),
      source,
      paced,
      waitMs,
    };
    try {
      const result = events.onEvent(
        error ? { ...base, type: 'rateLimit:throw', error } : { ...base, type: 'rateLimit:wait' },
      );
      if (result) void result.catch(() => {});
    } catch {
      // Observers cannot change request outcomes.
    }
  }
  return { run, observability, notify, captureBackground };
}

// A store can block between preview and dispatch. Coordinate clients by quota key.
function admission() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release, chargedUntil: 0, inStore: false };
}
const admissions = new WeakMap<ResponsePacer, Map<string, ReturnType<typeof admission>>>();

function coordinatePacing(
  pacer: ResponsePacer,
  options: HttpClientRateLimitOptions,
  notify: ReturnType<typeof trackRequests>['notify'],
  refreshIfNeeded: () => Promise<unknown> | undefined,
) {
  // A positive delay tells the toolkit to reject fail-fast contenders. There
  // is no server deadline for a busy local admission, so use the minimum tick.
  const busyDelay = 1;
  const early = options.throw && !pacer.checkSlot;
  const pending = admissions.get(pacer) ?? new Map<string, ReturnType<typeof admission>>();
  admissions.set(pacer, pending);
  const failed = new Map<string, number>();

  function release(key: string) {
    pending.get(key)?.release();
    pending.delete(key);
  }

  const cancel = (key: string) => (pacer.cancel ? pacer.cancel(key) : pacer.complete(key));
  const adapter: ResponsePacer = {
    async acquire(key) {
      // The toolkit bounds asynchronous acquisition by maxWaitTime and abort.
      while (pending.has(key)) {
        if (options.throw) return busyDelay;
        await pending.get(key)?.promise;
      }
      const delay = pacer.checkSlot?.(key, 'preview');
      if (delay) return delay;
      const refresh = refreshIfNeeded();
      if (refresh) {
        await refresh;
        if (pending.has(key)) return adapter.acquire(key);
      }
      // An acquire-only pacer cannot preview. In fail-fast mode it must
      // decide before an irreversible store charge, as in the toolkit.
      if (!options.store) return pacer.acquire(key);
      if (refresh) {
        const remaining = pacer.checkSlot?.(key, 'preview');
        if (remaining) return remaining;
      }
      if (early) {
        // Let the toolkit bound an async reservation. A stalled provider must
        // never own the store queue. Recheck ownership after an async grant.
        const slot = pacer.acquire(key);
        const delay = typeof slot === 'number' ? slot : await slot;
        if (delay !== 0) return delay;
        if (pending.has(key)) {
          await cancel(key);
          return busyDelay;
        }
      }
      pending.set(key, admission());
      return 0;
    },
    complete(key, budget) {
      // An acquire-only grant cannot be retimed after a slow store. Keep
      // fail-fast contenders out until the response supplies a fresh budget.
      if (early && options.store) release(key);
      // The toolkit also completes fetches which failed before transport entry.
      const count = failed.get(key);
      if (!budget && count) {
        if (count === 1) failed.delete(key);
        else failed.set(key, count - 1);
        return early ? cancel(key) : undefined;
      }
      return pacer.complete(key, budget);
    },
    cancel(key) {
      if (options.store) {
        release(key);
        if (!early) return;
      }
      return cancel(key);
    },
  };

  async function dispatch(
    guard: ReturnType<typeof guardStore>,
    key: string,
    prepare: () => Promise<void>,
    send: () => Promise<Response>,
    signal?: AbortSignal | null,
  ) {
    const { cooldown, charged, renew } = guard;
    const maxWait = options.maxWaitTime ?? 60_000;
    const deadline = Date.now() + maxWait;
    let source: 'store' | 'serverCooldown' = 'serverCooldown';
    let paced = true;
    let waitMs = maxWait;
    const timeout = new AbortController();
    const timer = setTimeout(
      () =>
        timeout.abort(
          new Error(`Rate limit wait exceeded maxWaitTime (${maxWait}ms) for resource '${key}'.`),
        ),
      maxWait,
    );
    const stop = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
    let rejectWait!: () => void;
    const cancelled = new Promise<never>((_, reject) => {
      rejectWait = () => reject(stop.reason);
    });
    stop.addEventListener('abort', rejectWait, { once: true });
    try {
      for (;;) {
        stop.throwIfAborted();
        await Promise.race([prepare(), cancelled]);
        stop.throwIfAborted();
        // A response may have changed the budget during local admission.
        const wait = (cooldown.get(key) ?? 0) - Date.now();
        source = wait <= 0 && !charged(key) ? 'store' : 'serverCooldown';
        paced = wait <= 0 && source !== 'store';
        if (wait <= 0) cooldown.delete(key);
        // The fail-fast acquire-only path already owns a reservation.
        if (early && paced) return send();
        const slot =
          source === 'store'
            ? await Promise.race([renew(key), cancelled])
            : wait > 0
              ? wait
              : pacer.checkSlot
                ? pacer.checkSlot(key, 'reserve')
                : pacer.acquire(key);
        let delay: number;
        if (typeof slot === 'number') delay = slot;
        else {
          try {
            delay = await Promise.race([slot, cancelled]);
          } catch (error) {
            // A remote pacer may grant a slot after cancellation.
            void slot
              .then((value) => {
                if (value === 0) return cancel(key);
              })
              .catch(() => undefined);
            throw error;
          }
        }
        if (delay === 0) {
          // Recheck both limits after asynchronous store or pacer admission.
          if (source === 'store') continue;
          // An async pacer can outlive a token. Refresh before the last check,
          // then enter transport synchronously with the verified local grant.
          if (typeof slot !== 'number') {
            try {
              await Promise.race([prepare(), cancelled]);
            } catch (error) {
              void Promise.resolve()
                .then(() => cancel(key))
                .catch(() => {});
              throw error;
            }
          }
          if ((cooldown.get(key) ?? 0) <= Date.now() && charged(key)) return send();
          await Promise.race([cancel(key), cancelled]);
          continue;
        }
        if (!Number.isFinite(delay) || delay < 0)
          throw new RangeError('Invalid response pacer delay');
        waitMs = options.throw ? delay : Math.min(delay, Math.max(0, deadline - Date.now()));
        if (options.throw)
          throw new Error(
            `Rate limit exceeded for resource '${key}'. Wait ${delay}ms before retrying.`,
          );
        notify(signal, key, paced, waitMs, undefined, source);
        let sleep: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            cancelled,
            new Promise<void>((resolve) => {
              sleep = setTimeout(resolve, delay);
            }),
          ]);
        } finally {
          clearTimeout(sleep);
        }
      }
    } catch (error) {
      if (!signal?.aborted && error instanceof Error && (timeout.signal.aborted || options.throw))
        notify(signal, key, paced, waitMs, error, source);
      failed.set(key, (failed.get(key) ?? 0) + 1);
      throw error;
    } finally {
      clearTimeout(timer);
      stop.removeEventListener('abort', rejectWait);
      if (!early) release(key);
    }
  }

  return { adapter, dispatch };
}

export function dataRateLimitOptions(
  refreshIfNeeded: () => Promise<unknown> | undefined,
  options: IRacingRateLimitOptions = {},
  store?: Store,
  resolver?: (url: string) => string,
  events?: HttpClientObservabilityOptions,
) {
  const { headroom = 0.1, pacer, ...settings } = options;
  const active = pacer === false ? undefined : (pacer ?? new InMemoryResponsePacer({ headroom }));
  const rateLimit: HttpClientRateLimitOptions = {
    ...settings,
    store,
    throw: settings.throw ?? false,
    resetFormat: settings.resetFormat ?? (pacer === false ? 'auto' : 'epoch-seconds'),
  };
  const guard = store && active ? guardStore(store, active, !!rateLimit.throw) : undefined;
  if (guard) rateLimit.store = guard.store;
  const tracker = trackRequests(guard ? events : undefined);
  const coordination =
    active && coordinatePacing(active, rateLimit, tracker.notify, refreshIfNeeded);
  rateLimit.pacer = coordination?.adapter;
  const key = resolver ?? settings.resourceExtractor ?? ((url: string) => new URL(url).origin);
  return {
    rateLimit,
    run: tracker.run,
    captureBackground: tracker.captureBackground,
    observability: guard && events?.onEvent ? tracker.observability : events,
    dispatch: async (
      url: string,
      prepare: () => Promise<void>,
      send: () => Promise<Response>,
      signal?: AbortSignal | null,
    ) => {
      if (coordination && guard)
        return coordination.dispatch(guard, key(url), prepare, send, signal);
      await prepare();
      return send();
    },
  };
}

/** Copy only quota metadata when replacing an API response with a linked payload. */
export function quotaHeaderNames(headers: HttpClientRateLimitOptions['headers']): string[] {
  return [
    'retry-after',
    'ratelimit',
    ...['ratelimit', 'x-ratelimit', 'rate-limit'].flatMap((prefix) =>
      ['limit', 'remaining', 'reset'].map((field) => prefix + '-' + field),
    ),
    ...Object.values(headers ?? {}).flatMap(
      (names) => names?.map((name: string) => name.trim().toLowerCase()).filter(Boolean) ?? [],
    ),
  ];
}
