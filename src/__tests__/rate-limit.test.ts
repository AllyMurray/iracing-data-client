import { InMemoryResponsePacer, type HttpClientStores } from '@http-client-toolkit/core';
import { describe, expect, it, mock, spyOn } from 'bun:test';
import {
  DEFAULT_RETRY_OPTIONS,
  IRacingClient,
  IRacingError,
  type IRacingClientOptions,
} from '../client';
import type { FetchLike } from '../auth/types';

const auth = {
  type: 'authorization-code',
  clientId: 'test',
  clientSecret: 'test',
  tokens: { accessToken: 'access' },
} as const;
const link = 'https://s3.example.com/payload';
const first = '/data/car/get';
const second = '/data/member/info';

function quota(remaining = 10) {
  return {
    'X-RateLimit-Limit': '100',
    'X-RateLimit-Remaining': String(remaining),
    'X-RateLimit-Reset': String(Math.floor(Date.now() / 1000) + 30),
  };
}

function linked(headers: Record<string, string>) {
  return Response.json({ link, expires: new Date(Date.now() + 60_000).toISOString() }, { headers });
}

describe('Data API pacing', () => {
  it('reserves 10% by default, waits across routes, and uses epoch seconds', async () => {
    const now = 1_800_000_000_000;
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const fetchFn = mock(async () => Response.json({}, { headers: quota() }));
    const waits: Array<number> = [];
    try {
      const client = new IRacingClient({
        auth,
        fetchFn,
        rateLimit: { maxWaitTime: 1 },
        observability: {
          onEvent(event) {
            if (event.type === 'rateLimit:wait' && event.paced) {
              waits.push(event.waitMs);
              clock.mockReturnValue(now + 30_000);
            }
          },
        },
      });
      await client.get(first);
      await client.get(second);
      expect(waits).toEqual([1]);
      expect(fetchFn).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it('uses configurable headroom and scopes independent quotas only when configured', async () => {
    const fetchFn = mock(async () => Response.json({}, { headers: quota(20) }));
    const client = new IRacingClient({
      auth,
      fetchFn,
      rateLimit: { headroom: 0.2, throw: true },
      resourceKeyResolver: (url) => new URL(url).pathname,
    });
    await client.get(first);
    await client.get(second);
    await expect(client.get(first)).rejects.toThrow('Rate limit exceeded');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('allows disabling pacing without disabling 429 cooldowns', async () => {
    const fetchFn = mock<FetchLike>()
      .mockResolvedValueOnce(Response.json({}, { headers: quota() }))
      .mockResolvedValueOnce(Response.json({}, { status: 429, headers: { 'Retry-After': '30' } }));
    const client = new IRacingClient({ auth, fetchFn, rateLimit: { pacer: false, throw: true } });
    await client.get(first);
    await expect(client.get(first)).rejects.toBeInstanceOf(IRacingError);
    await expect(client.get(first)).rejects.toThrow('Rate limit exceeded');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  for (const csv of [true, false]) {
    it(
      'applies the original API budget before the linked ' + (csv ? 'CSV' : 'JSON') + ' download',
      async () => {
        const order: Array<string> = [];
        const headers = quota(18);
        let observedBudget: unknown;
        const fetchFn = mock<FetchLike>(async (url, init) => {
          if (url !== link) return linked(headers);
          expect(init?.headers).toBeUndefined();
          order.push('download');
          return csv
            ? new Response('a,b', { headers: { 'Content-Type': 'text/csv' } })
            : Response.json({ car_id: 7 });
        });
        const options: IRacingClientOptions = {
          auth,
          fetchFn,
          rateLimit: {
            pacer: {
              acquire: () => 0,
              complete: (_, budget) => {
                order.push('budget');
                observedBudget = budget;
              },
            },
          },
        };
        const data = await new IRacingClient(options).get(first);
        expect(order).toEqual(['budget', 'download']);
        expect(observedBudget).toEqual({
          limit: 100,
          remaining: 18,
          resetAt: Number(headers['X-RateLimit-Reset']) * 1000,
        });
        expect(data).toMatchObject(csv ? { RawData: 'a,b' } : { carId: 7 });
        expect(fetchFn).toHaveBeenCalledTimes(2);
      },
    );
  }

  it('keeps cooldowns when a signed download fails', async () => {
    const fetchFn = mock<FetchLike>()
      .mockResolvedValueOnce(linked(quota(0)))
      .mockResolvedValueOnce(new Response('', { status: 403, statusText: 'Forbidden' }));
    const client = new IRacingClient({ auth, fetchFn, rateLimit: { throw: true } });
    await expect(client.get(first)).rejects.toThrow('Failed to fetch from S3');
    await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('retains custom header aliases on linked responses', async () => {
    const fetchFn = mock<FetchLike>()
      .mockResolvedValueOnce(linked({ 'X-Backoff': '30' }))
      .mockResolvedValueOnce(Response.json({}));
    const client = new IRacingClient({
      auth,
      fetchFn,
      rateLimit: { throw: true, headers: { retryAfter: ['X-Backoff'] } },
    });
    await client.get(first);
    await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe('dispatch after quota waits', () => {
  const now = 1_800_000_000_000;

  it('refreshes the prepared bearer token when the cooldown outlasts it', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const sent: Array<string | null> = [];
    const fetchFn = mock<FetchLike>(async (url, init) => {
      if (url === 'https://oauth.iracing.com/oauth2/token') {
        return Response.json({ access_token: 'fresh', token_type: 'Bearer', expires_in: 600 });
      }
      sent.push(new Headers(init?.headers).get('Authorization'));
      return Response.json(
        {},
        { headers: { ...quota(0), 'X-RateLimit-Reset': String(now / 1000 + 50) } },
      );
    });
    try {
      const client = new IRacingClient({
        auth: {
          ...auth,
          tokens: { ...auth.tokens, refreshToken: 'refresh', expiresAt: now / 1000 + 45 },
        },
        fetchFn,
        rateLimit: { maxWaitTime: 5 },
        observability: {
          onEvent(event) {
            if (event.type === 'rateLimit:wait') clock.mockReturnValue(now + 50_000);
          },
        },
      });
      await client.get(first);
      await client.get(second);
      expect(sent).toEqual(['Bearer access', 'Bearer fresh']);
      expect(fetchFn).toHaveBeenCalledTimes(3);
    } finally {
      clock.mockRestore();
    }
  });

  for (const failFast of [true, false]) {
    it(
      'charges each dispatched request once with a local store and throw=' + failFast,
      async () => {
        const clock = spyOn(Date, 'now').mockReturnValue(now);
        let charged = 0;
        const fetchFn = mock(async () =>
          Response.json(
            {},
            {
              headers: {
                'X-RateLimit-Limit': '10000',
                'X-RateLimit-Remaining': '4000',
                'X-RateLimit-Reset': String(now / 1000 + 1),
              },
            },
          ),
        );
        try {
          const client = new IRacingClient({
            auth,
            fetchFn,
            rateLimit: { throw: failFast },
            stores: {
              rateLimit: {
                async acquire() {
                  if (charged >= 3) return false;
                  charged++;
                  return true;
                },
                async canProceed() {
                  return charged < 3;
                },
                async record() {
                  charged++;
                },
                async reset() {
                  charged = 0;
                },
                async getWaitTime() {
                  return 10;
                },
                async getStatus() {
                  return { limit: 3, remaining: 3 - charged, resetTime: new Date(now + 60_000) };
                },
              },
            },
            observability: {
              onEvent(event) {
                if (event.type === 'rateLimit:wait') {
                  clock.mockReturnValue(Date.now() + event.waitMs);
                }
              },
            },
          });
          await client.get(first);
          clock.mockReturnValue(now + 1);
          const results = await Promise.allSettled([client.get(first), client.get(second)]);
          expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(failFast ? 1 : 2);
          expect(charged).toBe(fetchFn.mock.calls.length);
          if (failFast) {
            clock.mockReturnValue(now + 2);
            await client.get(second);
          }
          expect(fetchFn).toHaveBeenCalledTimes(3);
          expect(charged).toBe(3);
        } finally {
          clock.mockRestore();
        }
      },
    );
  }

  for (const duration of [4000, 6000]) {
    it(
      'limits cache lifetime to the signed expiry after a ' + duration + 'ms download',
      async () => {
        const clock = spyOn(Date, 'now').mockReturnValue(now);
        const ttls: number[] = [];
        const fetchFn = mock<FetchLike>(async (url) => {
          if (url === link) {
            clock.mockReturnValue(now + duration);
            return Response.json({ car_id: 1 });
          }
          if (Date.now() > now) return Response.json({ car_id: 2 });
          return Response.json({ link, expires: new Date(now + 5000).toISOString() });
        });
        try {
          const client = new IRacingClient({
            auth,
            fetchFn,
            stores: {
              cache: testCache(ttls),
            },
          });
          expect(await client.get(first)).toEqual({ carId: 1 });
          expect(ttls).toEqual(duration === 4000 ? [1] : []);
          clock.mockReturnValue(now + 6000);
          expect(await client.get(first)).toEqual({ carId: 2 });
          expect(fetchFn).toHaveBeenCalledTimes(3);
        } finally {
          clock.mockRestore();
        }
      },
    );
  }

  it('honours relative resets on opt-out unless the caller overrides the format', async () => {
    for (const resetFormat of [undefined, 'epoch-seconds'] as const) {
      const fetchFn = mock<FetchLike>()
        .mockResolvedValueOnce(
          Response.json({}, { status: 429, headers: { 'RateLimit-Reset': '30' } }),
        )
        .mockResolvedValueOnce(Response.json({ ok: true }));
      const client = new IRacingClient({
        auth,
        fetchFn,
        rateLimit: { pacer: false, throw: true, resetFormat },
      });
      await expect(client.get(first)).rejects.toMatchObject({ status: 429 });
      if (resetFormat) await expect(client.get(second)).resolves.toEqual({ ok: true });
      else await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
      expect(fetchFn).toHaveBeenCalledTimes(resetFormat ? 2 : 1);
    }
  });
});

function testCache(ttls: number[]): NonNullable<HttpClientStores['cache']> {
  let cached: unknown;
  return {
    async get() {
      return cached;
    },
    async set(_key, value, ttl) {
      cached = value;
      ttls.push(ttl);
    },
    async delete() {
      cached = undefined;
    },
    async clear() {
      cached = undefined;
    },
    async setWithTags() {
      throw new Error('unexpected cache tags');
    },
    async invalidateByTag() {
      return 0;
    },
    async invalidateByTags() {
      return 0;
    },
  };
}

function localStore(acquire: () => Promise<boolean>) {
  return {
    acquire,
    async canProceed() {
      return true;
    },
    async record() {},
    async reset() {},
    async getWaitTime() {
      return 1;
    },
    async getStatus() {
      return { limit: 10, remaining: 9, resetTime: new Date(Date.now() + 1000) };
    },
  };
}

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

describe('delayed quota admission', () => {
  const now = 1_800_000_000_000;
  it('keeps the last paced slot when the local store refuses admission', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    try {
      const store = localStore(
        mock(async () => true)
          .mockResolvedValueOnce(true)
          .mockResolvedValueOnce(false),
      );
      const fetchFn = mock(async () => Response.json({}, { headers: quota(11) }));
      const client = new IRacingClient({
        auth,
        fetchFn,
        stores: { rateLimit: store },
        rateLimit: { throw: true },
      });
      await client.get(first);
      clock.mockReturnValue(now + 15000);
      await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
      await client.get(second);
      expect(fetchFn).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it('rejects a built-in fail-fast contender while the store is still deciding', async () => {
    const entered = gate();
    const resume = gate();
    const acquire = mock(async () => {
      entered.open();
      await resume.promise;
      return true;
    });
    const client = new IRacingClient({
      auth,
      rateLimit: { throw: true, maxWaitTime: 200 },
      stores: {
        rateLimit: {
          ...localStore(acquire),
          async getCooldown() {
            if (acquire.mock.calls.length) await resume.promise;
            return undefined;
          },
        },
      },
      fetchFn: async () => Response.json({}),
    });
    const a = client.get(first);
    await entered.promise;
    try {
      await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
      expect(acquire).toHaveBeenCalledTimes(1);
    } finally {
      resume.open();
      await a;
    }
  });

  it('enters transport synchronously after the final window check', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const sends: number[] = [];
    try {
      const client = new IRacingClient({
        auth,
        stores: {
          rateLimit: {
            ...localStore(async () => true),
            async acquireWithWindow() {
              return { resetTime: new Date(now + 1) };
            },
          },
        },
        rateLimit: {
          pacer: {
            acquire: () => 0,
            complete() {},
            checkSlot(_, phase) {
              if (phase === 'reserve') queueMicrotask(() => clock.mockReturnValue(now + 1));
              return 0;
            },
          },
        },
        fetchFn: async () => {
          sends.push(Date.now());
          return Response.json({});
        },
      });
      await client.get(first);
      expect(sends).toEqual([now]);
    } finally {
      clock.mockRestore();
    }
  });

  for (const writeAfterReset of [true, false]) {
    it(
      'uses the window charged by a delayed store, write after reset=' + writeAfterReset,
      async () => {
        const clock = spyOn(Date, 'now').mockReturnValue(now);
        const charges = new Set<number>();
        const legacy = mock(async () => true);
        const acquireWithWindow = mock(async () => {
          if (writeAfterReset) clock.mockReturnValue(now + 1000);
          const end = Date.now() + 1000;
          if (charges.has(end)) return false;
          charges.add(end);
          clock.mockReturnValue(now + 1000);
          return { resetTime: new Date(end) };
        });
        const fetchFn = mock(async () => Response.json({ ok: true }));
        try {
          const client = new IRacingClient({
            auth,
            fetchFn,
            rateLimit: { throw: true },
            stores: {
              rateLimit: {
                ...localStore(legacy),
                acquireWithWindow,
                async getStatus() {
                  throw new Error('Unexpected snapshot');
                },
              },
            },
          });
          await expect(client.get(first)).resolves.toEqual({ ok: true });
          expect(acquireWithWindow).toHaveBeenCalledTimes(writeAfterReset ? 1 : 2);
          expect(charges.has(now + 2000)).toBe(true);
          await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
          expect(legacy).not.toHaveBeenCalled();
          expect(fetchFn).toHaveBeenCalledTimes(1);
        } finally {
          clock.mockRestore();
        }
      },
    );
  }

  it('refreshes a stale status snapshot before charging a fail-fast store', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const acquire = mock(async () => true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    try {
      const client = new IRacingClient({
        auth,
        rateLimit: { throw: true },
        fetchFn: async () => Response.json({ ok: true }),
        stores: {
          rateLimit: {
            ...localStore(acquire),
            async getStatus() {
              const resetTime = new Date(Date.now() + 1000);
              clock.mockReturnValue(now + 1000);
              return { limit: 1, remaining: 1, resetTime };
            },
          },
        },
      });
      expect(await client.get(first)).toEqual({ ok: true });
      expect(acquire).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });

  for (const resumedAt of [999, 1000]) {
    for (const atomic of [true, false]) {
      it(
        'renews local capacity when admission resumes at +' + resumedAt + 'ms, atomic=' + atomic,
        async () => {
          const clock = spyOn(Date, 'now').mockReturnValue(now);
          const sent = gate();
          const admitting = gate();
          const resume = gate();
          const charges: number[] = [];
          const sends: number[] = [];
          const windowEnd = () => (Date.now() < now + 1000 ? now + 1000 : now + 2000);
          const available = () => charges.filter((end) => end === windowEnd()).length < 2;
          async function record() {
            charges.push(windowEnd());
            if (charges.length === 2) {
              admitting.open();
              await resume.promise;
            }
          }
          const client = new IRacingClient({
            auth,
            stores: {
              rateLimit: {
                ...localStore(async () => true),
                acquire: atomic
                  ? async () => {
                      if (!available()) return false;
                      await record();
                      return true;
                    }
                  : undefined,
                canProceed: async () => available(),
                record,
                getStatus: async () => ({
                  limit: 2,
                  remaining: Number(available()),
                  resetTime: new Date(windowEnd()),
                }),
                getWaitTime: async () => 100,
              },
            },
            rateLimit: { maxWaitTime: 20 },
            observability: {
              onEvent(event) {
                if (event.type === 'rateLimit:wait')
                  clock.mockReturnValue(Date.now() + event.waitMs);
              },
            },
            fetchFn: async () => {
              sends.push(Date.now());
              if (sends.length > 1) return Response.json({});
              sent.open();
              await admitting.promise;
              return Response.json(
                {},
                { headers: { ...quota(10), 'X-RateLimit-Reset': String(now / 1000 + 1) } },
              );
            },
          });
          try {
            const a = client.get(first);
            await sent.promise;
            const b = client.get(second);
            await a;
            clock.mockReturnValue(now + resumedAt);
            resume.open();
            await b;
            await client.get(first);
            await expect(client.get(second)).rejects.toThrow('maxWaitTime');
            expect(sends).toEqual([now, now + 1000, now + 1000]);
            expect(charges).toEqual([now + 1000, now + 1000, now + 2000, now + 2000]);
          } finally {
            resume.open();
            clock.mockRestore();
          }
        },
      );
    }
  }
  for (const vary of ['Accept, AUTHORIZATION', 'Accept']) {
    it('respects stale-if-error across token refresh with Vary ' + vary, async () => {
      const clock = spyOn(Date, 'now').mockReturnValue(now);
      const sent: Array<string | null> = [];
      try {
        const client = new IRacingClient({
          auth: {
            ...auth,
            tokens: { ...auth.tokens, refreshToken: 'refresh', expiresAt: now / 1000 + 45 },
          },
          stores: {
            cache: testCache([]),
            rateLimit: localStore(async () => {
              if (sent.length) clock.mockReturnValue(now + 50000);
              return true;
            }),
          },
          fetchFn: async (url, init) => {
            if (url === 'https://oauth.iracing.com/oauth2/token')
              return Response.json({
                access_token: 'fresh',
                token_type: 'Bearer',
                expires_in: 600,
              });
            sent.push(new Headers(init?.headers).get('Authorization'));
            if (sent.length > 1) return Response.json({}, { status: 503 });
            return Response.json(
              { version: 1 },
              { headers: { Vary: vary, 'Cache-Control': 'max-age=1, stale-if-error=600' } },
            );
          },
        });
        await client.get(first);
        expect(await client.get(first)).toEqual({ version: 1 });
        clock.mockReturnValue(now + 2000);
        const response = client.get(first);
        if (vary === 'Accept') await expect(response).resolves.toEqual({ version: 1 });
        else await expect(response).rejects.toMatchObject({ status: 503 });
        expect(sent).toEqual(['Bearer access', 'Bearer fresh']);
      } finally {
        clock.mockRestore();
      }
    });
  }

  it('permits concurrent fetches before quota headers arrive even in fail-fast mode', async () => {
    const started = gate();
    const release = gate();
    const client = new IRacingClient({
      auth,
      stores: { rateLimit: localStore(async () => true) },
      rateLimit: { throw: true },
      fetchFn: async (url) => {
        if (typeof url === 'string' && url.endsWith(first)) {
          started.open();
          await release.promise;
        }
        return Response.json({ ok: true });
      },
    });
    const a = client.get(first);
    try {
      await started.promise;
      expect(await client.get(second)).toEqual({ ok: true });
    } finally {
      release.open();
      await a;
    }
  });

  for (const mode of ['store', 'shared', 'acquire-only']) {
    it('spaces sends after delayed local admission with ' + mode, async () => {
      const memory = new InMemoryResponsePacer();
      const pacer =
        mode === 'acquire-only'
          ? { acquire: memory.acquire.bind(memory), complete: memory.complete.bind(memory) }
          : memory;
      const clock = spyOn(Date, 'now').mockReturnValue(now);
      const started = gate();
      const release = gate();
      const sends: number[] = [];
      try {
        const store = localStore(async () => {
          if (sends.length === 1) {
            started.open();
            await release.promise;
          }
          return true;
        });
        const options: IRacingClientOptions = {
          auth,
          stores: { rateLimit: store },
          rateLimit: { pacer },
          fetchFn: async () => {
            sends.push(Date.now());
            return Response.json(
              {},
              { headers: { ...quota(100), 'X-RateLimit-Reset': String(now / 1000 + 1) } },
            );
          },
          observability: {
            onEvent(event) {
              if (event.type === 'rateLimit:wait') {
                clock.mockReturnValue(Date.now() + event.waitMs);
              }
            },
          },
        };
        const client = new IRacingClient(options);
        const other =
          mode === 'shared' ? new IRacingClient({ ...options, stores: undefined }) : client;
        await client.get(first);
        clock.mockReturnValue(now + 100);
        const a = client.get(first);
        await started.promise;
        clock.mockReturnValue(now + 200);
        const b = other.get(second);
        await new Promise((resolve) => setTimeout(resolve, 0));
        release.open();
        if (mode === 'acquire-only') {
          await new Promise((resolve) => setTimeout(resolve, 1));
          clock.mockReturnValue(now + 220);
        }
        await Promise.all([a, b]);
        expect(sends).toHaveLength(3);
        expect(sends[2] - sends[1]).toBeGreaterThanOrEqual(7);
      } finally {
        release.open();
        clock.mockRestore();
      }
    });
  }
  it('honours a new cooldown during final pacing after store admission', async () => {
    const started = gate();
    const waiting = gate();
    const release = gate();
    const acquire = mock(() => 0)
      .mockReturnValueOnce(0)
      .mockImplementationOnce(() => {
        waiting.open();
        return 10;
      });
    const fetchFn = mock(async () => {
      started.open();
      await release.promise;
      return Response.json({}, { status: 429, headers: { 'Retry-After': '30' } });
    });
    const client = new IRacingClient({
      auth,
      fetchFn,
      stores: { rateLimit: localStore(async () => true) },
      rateLimit: { pacer: { acquire, complete() {} }, maxWaitTime: 60 },
    });
    const a = client.get(first);
    await started.promise;
    const b = client.get(second);
    await waiting.promise;
    release.open();
    await expect(a).rejects.toMatchObject({ status: 429 });
    await expect(b).rejects.toThrow('maxWaitTime');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('checks a fail-fast acquire-only pacer before charging the store', async () => {
    const acquire = mock(() => 500).mockReturnValueOnce(0);
    const charge = mock(async () => true);
    const client = new IRacingClient({
      auth,
      fetchFn: async () => Response.json({}),
      stores: { rateLimit: localStore(charge) },
      rateLimit: { pacer: { acquire, complete() {} }, throw: true },
    });
    await client.get(first);
    await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
    expect(charge).toHaveBeenCalledTimes(1);
  });

  it('releases the queue and cancels a custom slot granted after timeout', async () => {
    const late = gate();
    const cancel = mock(() => {});
    const acquire = mock(async () => 0).mockImplementationOnce(async () => {
      await late.promise;
      return 0;
    });
    const fetchFn = mock(async () => Response.json({}));
    const client = new IRacingClient({
      auth,
      fetchFn,
      stores: { rateLimit: localStore(async () => true) },
      rateLimit: { pacer: { acquire, cancel, complete() {} }, maxWaitTime: 20 },
    });
    await expect(client.get(first)).rejects.toThrow('maxWaitTime');
    late.open();
    await client.get(second);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('blocks dispatch during cooldown persistence and bounds slow pacer cancellation', async () => {
    const sending = gate();
    const reserved = gate();
    const write = gate();
    const persist = gate();
    const release = gate();
    const cancel = mock(() => persist.promise);
    const acquire = mock(async () => 0)
      .mockResolvedValueOnce(0)
      .mockImplementationOnce(async () => {
        reserved.open();
        await release.promise;
        return 0;
      });
    const fetchFn = mock(async () => {
      sending.open();
      await reserved.promise;
      return Response.json({}, { status: 429, headers: { 'Retry-After': '30' } });
    });
    const client = new IRacingClient({
      auth,
      fetchFn,
      stores: {
        rateLimit: {
          ...localStore(async () => true),
          async setCooldown() {
            write.open();
            await persist.promise;
          },
        },
      },
      rateLimit: { pacer: { acquire, cancel, complete() {} }, maxWaitTime: 60 },
    });
    const a = client.get(first);
    await sending.promise;
    const b = client.get(second);
    try {
      await write.promise;
      release.open();
      await expect(b).rejects.toThrow('maxWaitTime');
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    } finally {
      persist.open();
      await expect(a).rejects.toMatchObject({ status: 429 });
    }
  });

  for (const resetMs of [500, 2000]) {
    it(
      'reuses a local charge only within its window after a concurrent cooldown, reset=' + resetMs,
      async () => {
        const clock = spyOn(Date, 'now').mockReturnValue(now);
        const sent = gate();
        const admitting = gate();
        const resume = gate();
        const acquire = mock(async () => true)
          .mockResolvedValueOnce(true)
          .mockImplementationOnce(async () => {
            admitting.open();
            await resume.promise;
            return true;
          });
        const fetchFn = mock(async () => Response.json({})).mockImplementationOnce(async () => {
          sent.open();
          await admitting.promise;
          return Response.json({}, { status: 429, headers: { 'Retry-After': '1' } });
        });
        const client = new IRacingClient({
          auth,
          fetchFn,
          stores: {
            rateLimit: {
              ...localStore(acquire),
              async getStatus() {
                return { limit: 10, remaining: 8, resetTime: new Date(Date.now() + resetMs) };
              },
            },
          },
          rateLimit: { maxWaitTime: 20 },
          observability: {
            onEvent(event) {
              if (event.type === 'rateLimit:wait') clock.mockReturnValue(now + 1000);
            },
          },
        });
        try {
          const a = client.get(first);
          await sent.promise;
          const b = client.get(second);
          await expect(a).rejects.toMatchObject({ status: 429 });
          resume.open();
          await b;
          expect(fetchFn).toHaveBeenCalledTimes(2);
          expect(acquire).toHaveBeenCalledTimes(resetMs > 1000 ? 2 : 3);
        } finally {
          resume.open();
          clock.mockRestore();
        }
      },
    );
  }

  it('rejects a competing fail-fast reservation before slow store admission', async () => {
    const memory = new InMemoryResponsePacer();
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const started = gate();
    const release = gate();
    const charge = mock(async () => {
      started.open();
      await release.promise;
      return true;
    }).mockResolvedValueOnce(true);
    const sent = gate();
    const respond = gate();
    const fetchFn = mock(async () => {
      if (Date.now() !== now) {
        sent.open();
        await respond.promise;
      }
      return Response.json(
        {},
        {
          headers: { ...quota(100), 'X-RateLimit-Reset': String(now / 1000 + 1) },
        },
      );
    });
    const client = new IRacingClient({
      auth,
      fetchFn,
      stores: { rateLimit: localStore(charge) },
      rateLimit: {
        pacer: { acquire: memory.acquire.bind(memory), complete: memory.complete.bind(memory) },
        throw: true,
      },
    });
    try {
      await client.get(first);
      clock.mockReturnValue(now + 100);
      const a = client.get(first);
      await started.promise;
      clock.mockReturnValue(now + 200);
      await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
      release.open();
      await sent.promise;
      await expect(client.get(second)).rejects.toThrow('Rate limit exceeded');
      respond.open();
      await a;
      expect(charge).toHaveBeenCalledTimes(2);
      expect(fetchFn).toHaveBeenCalledTimes(2);
    } finally {
      release.open();
      respond.open();
      clock.mockRestore();
    }
  });

  it('rechecks a shared cooldown after fail-fast OAuth refresh during a store write', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const refresh = gate();
    const refreshed = gate();
    const writing = gate();
    const persisted = gate();
    const store = {
      ...localStore(async () => {
        clock.mockReturnValue(now + 50000);
        return true;
      }),
      async setCooldown() {
        writing.open();
        await persisted.promise;
      },
    };
    const cancel = mock(() => {});
    const fetchFn = mock<FetchLike>(async (url) => {
      if (url !== 'https://oauth.iracing.com/oauth2/token')
        throw new Error('unexpected API dispatch');
      refresh.open();
      await refreshed.promise;
      return Response.json({ access_token: 'fresh', token_type: 'Bearer', expires_in: 600 });
    });
    const client = new IRacingClient({
      auth: {
        ...auth,
        tokens: { ...auth.tokens, refreshToken: 'refresh', expiresAt: now / 1000 + 45 },
      },
      fetchFn,
      stores: { rateLimit: store },
      rateLimit: { throw: true, pacer: { acquire: () => 0, cancel, complete() {} } },
    });
    const sibling = new IRacingClient({
      auth,
      stores: { rateLimit: store },
      fetchFn: async () => Response.json({}, { status: 429, headers: { 'Retry-After': '30' } }),
    });
    const pending = client.get(first);
    await refresh.promise;
    const limited = sibling.get(second);
    try {
      await writing.promise;
      refreshed.open();
      await expect(pending).rejects.toThrow('Rate limit exceeded');
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    } finally {
      persisted.open();
      await expect(limited).rejects.toMatchObject({ status: 429 });
      clock.mockRestore();
    }
  });

  it('emits correlated pacing events for a final dispatch timeout', async () => {
    const events: Array<{ type: string; requestId: string; paced?: boolean }> = [];
    const client = new IRacingClient({
      auth,
      fetchFn: async () => {
        throw new Error('unexpected dispatch');
      },
      stores: { rateLimit: localStore(async () => true) },
      rateLimit: { pacer: { acquire: () => 200, complete() {} }, maxWaitTime: 20 },
      observability: {
        onEvent(event) {
          events.push(event);
        },
      },
    });
    await expect(client.get(first)).rejects.toThrow('maxWaitTime');
    expect(events.map((e) => e.type)).toEqual([
      'request:start',
      'rateLimit:wait',
      'rateLimit:throw',
      'request:error',
    ]);
    expect(events.slice(1, 3).every((e) => e.paced && e.requestId === events[0].requestId)).toBe(
      true,
    );
  });

  it('correlates background revalidation pacing without a prepared request', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const finished = gate();
    const ids: string[] = [];
    const acquire = mock(() => 200).mockReturnValueOnce(0);
    try {
      const client = new IRacingClient({
        auth,
        fetchFn: async () =>
          Response.json(
            { ok: true },
            {
              headers: { 'Cache-Control': 'max-age=1, stale-while-revalidate=60' },
            },
          ),
        stores: { cache: testCache([]), rateLimit: localStore(async () => true) },
        rateLimit: { pacer: { acquire, complete() {} }, maxWaitTime: 20 },
        observability: {
          onEvent(event) {
            if (event.type === 'cache:revalidate' && event.phase === 'scheduled')
              ids.push(event.requestId);
            if (event.type === 'rateLimit:wait' || event.type === 'rateLimit:throw')
              ids.push(event.requestId);
            if (event.type === 'cache:revalidate' && event.phase === 'error') finished.open();
          },
        },
      });
      await client.get(first);
      clock.mockReturnValue(now + 2000);
      expect(await client.get(first)).toEqual({ ok: true });
      await finished.promise;
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(1);
    } finally {
      clock.mockRestore();
    }
  });

  it('drops the original cache validators when a retry refreshes the bearer', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const sent: Headers[] = [];
    try {
      const client = new IRacingClient({
        auth: {
          ...auth,
          tokens: { ...auth.tokens, refreshToken: 'refresh', expiresAt: now / 1000 + 45 },
        },
        stores: { cache: testCache([]) },
        retry: { ...DEFAULT_RETRY_OPTIONS, maxRetries: 1, baseDelay: 1, jitter: 'none' },
        fetchFn: async (url, init) => {
          if (url === 'https://oauth.iracing.com/oauth2/token')
            return Response.json({ access_token: 'fresh', token_type: 'Bearer', expires_in: 600 });
          const headers = new Headers(init?.headers);
          sent.push(headers);
          if (sent.length === 2) {
            clock.mockReturnValue(now + 50000);
            return Response.json({}, { status: 503 });
          }
          if (headers.has('if-none-match') || headers.has('if-modified-since'))
            return new Response(null, { status: 304 });
          return Response.json(
            { version: sent.length },
            {
              headers: {
                Vary: 'Authorization',
                'Cache-Control': 'max-age=1, stale-if-error=600',
                'Last-Modified': new Date(now - 10000).toUTCString(),
                ETag: '"old"',
              },
            },
          );
        },
      });
      expect(await client.get(first)).toEqual({ version: 1 });
      clock.mockReturnValue(now + 2000);
      expect(await client.get(first)).toEqual({ version: 3 });
      expect(sent[1].get('if-none-match')).toBe('"old"');
      expect(sent[2].get('authorization')).toBe('Bearer fresh');
    } finally {
      clock.mockRestore();
    }
  });

  it('drops stale cache validators if admission changes the bearer', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const sent: Headers[] = [];
    try {
      const client = new IRacingClient({
        auth: {
          ...auth,
          tokens: { ...auth.tokens, refreshToken: 'refresh', expiresAt: now / 1000 + 45 },
        },
        stores: {
          cache: testCache([]),
          rateLimit: localStore(async () => {
            if (sent.length) clock.mockReturnValue(now + 50000);
            return true;
          }),
        },
        fetchFn: async (url, init) => {
          if (url === 'https://oauth.iracing.com/oauth2/token')
            return Response.json({ access_token: 'fresh', token_type: 'Bearer', expires_in: 600 });
          const headers = new Headers(init?.headers);
          sent.push(headers);
          if (headers.has('if-modified-since') || headers.has('if-none-match'))
            return new Response(null, { status: 304 });
          return Response.json(
            { version: sent.length },
            {
              headers: {
                Vary: 'Authorization',
                'Cache-Control': 'max-age=1',
                'Last-Modified': new Date(now - 10000).toUTCString(),
                ETag: '"variant"',
              },
            },
          );
        },
      });
      expect(await client.get(first)).toEqual({ version: 1 });
      clock.mockReturnValue(now + 2000);
      expect(await client.get(first)).toEqual({ version: 2 });
      expect(sent[1].get('authorization')).toBe('Bearer fresh');
    } finally {
      clock.mockRestore();
    }
  });

  it('caches Vary Authorization using the bearer refreshed after store admission', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const sent: Array<string | null> = [];
    try {
      const client = new IRacingClient({
        auth: {
          ...auth,
          tokens: { ...auth.tokens, refreshToken: 'refresh', expiresAt: now / 1000 + 45 },
        },
        stores: {
          cache: testCache([]),
          rateLimit: localStore(async () => {
            clock.mockReturnValue(now + 50000);
            return true;
          }),
        },
        fetchFn: async (url, init) => {
          if (url === 'https://oauth.iracing.com/oauth2/token')
            return Response.json({ access_token: 'fresh', token_type: 'Bearer', expires_in: 600 });
          sent.push(new Headers(init?.headers).get('Authorization'));
          return Response.json(
            { ok: true },
            { headers: { Vary: 'Authorization', 'Cache-Control': 'max-age=600' } },
          );
        },
      });
      await client.get(first);
      await client.get(first);
      expect(sent).toEqual(['Bearer fresh']);
    } finally {
      clock.mockRestore();
    }
  });

  it('checks pacing again after shared OAuth refresh finishes', async () => {
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const started = gate();
    const release = gate();
    const sends: number[] = [];
    try {
      const client = new IRacingClient({
        auth: {
          ...auth,
          tokens: { ...auth.tokens, refreshToken: 'refresh', expiresAt: now / 1000 + 45 },
        },
        rateLimit: { maxWaitTime: 100 },
        fetchFn: async (url) => {
          if (url === 'https://oauth.iracing.com/oauth2/token') {
            started.open();
            await release.promise;
            return Response.json({ access_token: 'fresh', token_type: 'Bearer', expires_in: 600 });
          }
          sends.push(Date.now());
          return Response.json(
            {},
            { headers: { ...quota(13), 'X-RateLimit-Reset': String(now / 1000 + 60) } },
          );
        },
        observability: {
          onEvent(event) {
            if (event.type === 'rateLimit:wait')
              setTimeout(() => clock.mockReturnValue(Date.now() + 15000), 0);
          },
        },
      });
      await client.get(first);
      const a = client.get(first);
      await started.promise;
      clock.mockReturnValue(now + 30000);
      const b = client.get(second);
      release.open();
      await Promise.all([a, b]);
      expect(sends).toEqual([now, now + 30000, now + 45000]);
    } finally {
      release.open();
      clock.mockRestore();
    }
  });
});
