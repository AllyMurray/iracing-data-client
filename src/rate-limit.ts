import {
  InMemoryResponsePacer,
  type HttpClientObservabilityOptions,
  type HttpClientRateLimitOptions,
  type HttpClientStores,
  type ResponsePacer,
} from '@http-client-toolkit/core';

/** Response pacing is independent of the optional local rate-limit store. */
export interface IRacingRateLimitOptions extends Omit<
  HttpClientRateLimitOptions,
  'store' | 'pacer'
> {
  /** Fraction of the advertised total reserved by the built-in pacer. Defaults to 0.1. */
  headroom?: number;
  /** Supply a shared pacer or set false to disable pacing while retaining cooldowns. */
  pacer?: ResponsePacer | false;
}

// A store can block between preview and dispatch. Serialize just that interval
// across SDK clients sharing a pacer, never the response or linked download.
const cooldowns = new WeakMap<NonNullable<HttpClientStores['rateLimit']>, Map<string, number>>();
const admissions = new WeakMap<ResponsePacer, Map<string, Promise<void>>>();

function coordinatePacing(
  pacer: ResponsePacer,
  options: HttpClientRateLimitOptions,
  refreshIfNeeded: () => Promise<unknown> | undefined,
) {
  const early = options.throw && !pacer.checkSlot;
  const cooldown = (options.store && cooldowns.get(options.store)) ?? new Map<string, number>();
  if (options.store) cooldowns.set(options.store, cooldown);
  const pending = admissions.get(pacer) ?? new Map<string, Promise<void>>();
  admissions.set(pacer, pending);
  const releases = new Map<string, () => void>();
  const failed = new Map<string, number>();

  function release(key: string) {
    releases.get(key)?.();
    releases.delete(key);
    pending.delete(key);
  }

  const adapter: ResponsePacer = {
    async acquire(key) {
      // The toolkit bounds asynchronous acquisition by maxWaitTime and abort.
      while (pending.has(key)) await pending.get(key);
      const delay = pacer.checkSlot?.(key, 'preview');
      if (delay) return delay;
      const refresh = refreshIfNeeded();
      if (refresh) {
        await refresh;
        while (pending.has(key)) await pending.get(key);
      }
      // An acquire-only pacer cannot preview. In fail-fast mode it must
      // decide before an irreversible store charge, as in the toolkit.
      if (!options.store || early) return pacer.acquire(key);
      const remaining = pacer.checkSlot?.(key, 'preview');
      if (remaining) return remaining;
      pending.set(key, new Promise<void>((resolve) => releases.set(key, resolve)));
      return 0;
    },
    complete(key, budget) {
      // The toolkit also completes fetches which failed before transport entry.
      const count = failed.get(key);
      if (!budget && count) {
        if (count === 1) failed.delete(key);
        else failed.set(key, count - 1);
        return;
      }
      return pacer.complete(key, budget);
    },
    cancel(key) {
      if (options.store && !early) return release(key);
      return pacer.cancel ? pacer.cancel(key) : pacer.complete(key);
    },
  };

  async function dispatch(key: string, signal?: AbortSignal | null) {
    const maxWait = options.maxWaitTime ?? 60_000;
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
        const refresh = refreshIfNeeded();
        if (refresh) await Promise.race([refresh, cancelled]);
        stop.throwIfAborted();
        // A response may have changed the budget during local admission.
        const wait = (cooldown.get(key) ?? 0) - Date.now();
        if (wait <= 0) cooldown.delete(key);
        const slot =
          wait > 0 ? wait : pacer.checkSlot ? pacer.checkSlot(key, 'reserve') : pacer.acquire(key);
        let delay: number;
        if (typeof slot === 'number') delay = slot;
        else {
          try {
            delay = await Promise.race([slot, cancelled]);
          } catch (error) {
            // A remote pacer may grant a slot after cancellation.
            void slot
              .then((value) => {
                if (value === 0) return pacer.cancel ? pacer.cancel(key) : pacer.complete(key);
              })
              .catch(() => undefined);
            throw error;
          }
        }
        if (delay === 0) {
          // A remote reservation may resolve after another response set a cooldown.
          if ((cooldown.get(key) ?? 0) <= Date.now()) return;
          await (pacer.cancel ? pacer.cancel(key) : pacer.complete(key));
          continue;
        }
        if (!Number.isFinite(delay) || delay < 0)
          throw new RangeError('Invalid response pacer delay');
        if (options.throw)
          throw new Error(
            `Rate limit exceeded for resource '${key}'. Wait ${delay}ms before retrying.`,
          );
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
      failed.set(key, (failed.get(key) ?? 0) + 1);
      throw error;
    } finally {
      clearTimeout(timer);
      stop.removeEventListener('abort', rejectWait);
      release(key);
    }
  }

  return { adapter, dispatch: early ? undefined : dispatch, cooldown };
}

export function dataRateLimitOptions(
  refreshIfNeeded: () => Promise<unknown> | undefined,
  options: IRacingRateLimitOptions = {},
  store?: HttpClientStores['rateLimit'],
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
  const coordination = active && coordinatePacing(active, rateLimit, refreshIfNeeded);
  rateLimit.pacer = coordination?.adapter;
  const key = resolver ?? settings.resourceExtractor ?? ((url: string) => new URL(url).origin);
  const dispatch = coordination?.dispatch;
  if (!coordination || !store || !dispatch) return { rateLimit, observability: events };
  // Reuse the toolkit's parsed cooldown, including aliases and reset formats.
  const observability: HttpClientObservabilityOptions = {
    ...events,
    onEvent(event) {
      if (event.type === 'serverCooldown:set') {
        const { cooldown } = coordination;
        const now = Date.now();
        for (const [id, until] of cooldown) if (until <= now) cooldown.delete(id);
        cooldown.set(
          event.resourceKey,
          Math.max(cooldown.get(event.resourceKey) ?? 0, now + event.waitMs),
        );
      }
      return events?.onEvent?.(event);
    },
  };
  return {
    rateLimit,
    observability,
    beforeDispatch: (url: string, signal?: AbortSignal | null) => dispatch(key(url), signal),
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
