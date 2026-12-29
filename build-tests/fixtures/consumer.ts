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
  type LookupCurrentSeasonResponse,
  type MemberAwardsResponse,
  type MemberGetResponse,
  type ResultsGetResponse,
  type ResultsLapDataResponse,
  type RetryOptions,
  type SeriesSeasonsResponse,
  type SessionRegDriversListParams,
  type SessionRegDriversListResponse,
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
accepts<Promise<LookupCurrentSeasonResponse>>(client.lookup.currentSeason());
const session = { subsessionId: 123 } satisfies SessionRegDriversListParams;
accepts<Promise<SessionRegDriversListResponse>>(client.session.regDriversList(session));
accepts<Promise<unknown>>(client.member.get({ custIds: [123] }));
accepts<number>(client.getPendingRequestCount());
accepts<RetryOptions>(DEFAULT_RETRY_OPTIONS);

declare const cars: CarGetResponse;
accepts<number>(cars[0].carId);
declare const season: LookupCurrentSeasonResponse;
accepts<string>(season[0].lookups[0].lookupValues[0].value);
declare const roster: SessionRegDriversListResponse;
accepts<number>(roster.entries[0].custId);
accepts<string | undefined>(roster.entries[0].teamName);
declare const awards: MemberAwardsResponse;
accepts<number | undefined>(awards.data.custId);
// @ts-expect-error The awards response can omit the customer ID.
accepts<number>(awards.data.custId);
declare const members: MemberGetResponse;
accepts<number | undefined>(members.members[0].licenses?.[0].irating);
declare const race: ResultsGetResponse;
const result = race.sessionResults[0].results[0];
accepts<number | undefined>(result.driverResults?.[0].custId);
// @ts-expect-error Team rows can lack an individual customer ID.
accepts<number>(result.custId);
declare const laps: ResultsLapDataResponse;
accepts<number | undefined>(laps.chunkInfo?.rows);
// @ts-expect-error A successful lap response can have no chunks.
accepts<number>(laps.chunkInfo.rows);
declare const series: SeriesSeasonsResponse;
accepts<number | undefined>(series[0].regUserCount);
accepts<number | undefined>(series[0].schedules[0].raceWeekCarClassIds?.[0]);
declare const event: HttpClientEvent;
accepts<string>(event.type);
declare const error: IRacingError;
accepts<Error>(error);
accepts<boolean>(error.isRateLimited);

// @ts-expect-error Authentication options are required.
new IRacingDataClient({});
// @ts-expect-error Customer IDs must be numbers.
void client.member.get({ custIds: ['invalid'] });
// @ts-expect-error The registration list requires a subsession ID.
void client.session.regDriversList();
// @ts-expect-error The subsession ID must be a number.
void client.session.regDriversList({ subsessionId: '123' });
// @ts-expect-error Generated car IDs must retain their numeric type.
accepts<string>(cars[0].carId);
