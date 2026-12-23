import { describe, expect, it, mock, spyOn } from 'bun:test';
import { IRacingClient, IRacingError, type IRacingClientOptions } from '../client';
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
