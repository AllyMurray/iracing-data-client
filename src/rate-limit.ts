import {
  InMemoryResponsePacer,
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

export function dataRateLimitOptions(
  options: IRacingRateLimitOptions = {},
  store?: HttpClientStores['rateLimit'],
): HttpClientRateLimitOptions {
  const { headroom = 0.1, pacer, ...settings } = options;
  return {
    ...settings,
    store,
    throw: settings.throw ?? false,
    resetFormat: settings.resetFormat ?? 'epoch-seconds',
    pacer: pacer === false ? undefined : (pacer ?? new InMemoryResponsePacer({ headroom })),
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
