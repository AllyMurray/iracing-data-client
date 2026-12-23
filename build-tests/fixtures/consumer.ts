import {
  IRacingDataClient,
  IRacingError,
  DEFAULT_RETRY_OPTIONS,
  type AuthConfig,
  type CarGetResponse,
  type HttpClientEvent,
  type IRacingClientOptions,
  type IRacingClientStores,
  type IRacingRateLimitOptions,
  type RetryOptions,
} from 'iracing-data-client';

function accepts<T>(_value: T): void {}

const auth = {
  type: 'authorization-code',
  clientId: 'package-test',
  clientSecret: 'package-test',
  tokens: { accessToken: 'package-test' },
} satisfies AuthConfig;

const options = {
  auth,
  retry: DEFAULT_RETRY_OPTIONS,
  rateLimit: { headroom: 0.15, throw: false } satisfies IRacingRateLimitOptions,
  resourceKeyResolver: (url) => new URL(url).origin,
} satisfies IRacingClientOptions;

const acquireWithWindow: NonNullable<
  IRacingClientStores['rateLimit']
>['acquireWithWindow'] = async (_resource, priority) =>
  priority === 'user' ? { resetTime: new Date(Date.now() + 1000) } : false;
accepts<Promise<false | { resetTime: Date }>>(acquireWithWindow('example'));

const client = new IRacingDataClient(options);
accepts<Promise<CarGetResponse>>(client.car.get());
accepts<Promise<unknown>>(client.member.get({ custIds: [123] }));
accepts<number>(client.getPendingRequestCount());
accepts<RetryOptions>(DEFAULT_RETRY_OPTIONS);

declare const cars: CarGetResponse;
accepts<number>(cars[0].carId);
declare const event: HttpClientEvent;
accepts<string>(event.type);
declare const error: IRacingError;
accepts<Error>(error);
accepts<boolean>(error.isRateLimited);

// @ts-expect-error Authentication options are required.
new IRacingDataClient({});
// @ts-expect-error Customer IDs must be numbers.
void client.member.get({ custIds: ['invalid'] });
// @ts-expect-error Generated car IDs must retain their numeric type.
accepts<string>(cars[0].carId);
