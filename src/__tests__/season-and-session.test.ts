import { describe, expect, it, mock } from 'bun:test';
import { deepStrictEqual, rejects } from 'node:assert/strict';
import customerHeats from '../../samples/league.cust_league_sessions_var_heats.json';
import customerSessions from '../../samples/league.cust_league_sessions_var_missing_images.json';
import customerWeather from '../../samples/league.cust_league_sessions_var_short_weather.json';
import leagueSessions from '../../samples/league.season_sessions_var_mixed.json';
import leagueWeather from '../../samples/league.season_sessions_var_weather.json';
import season from '../../samples/lookup.current_season.json';
import singleDriver from '../../samples/session.reg_drivers_list.json';
import drivers from '../../samples/session.reg_drivers_list_var2.json';
import missingFlair from '../../samples/session.reg_drivers_list_var_missing_flair.json';
import teams from '../../samples/session.reg_drivers_list_var_teams.json';
import empty from '../../samples/session.reg_drivers_list_var_empty.json';
import { toCamelCase } from '../../scripts/generate-sdk/utils';
import { IRacingDataClient, type FetchLike } from '../index';
import { createMockResponse } from './test-utils';

function withResponse(data: unknown) {
  const fetchFn = mock<FetchLike>().mockResolvedValueOnce(createMockResponse(data));
  const client = new IRacingDataClient({
    auth: {
      type: 'authorization-code',
      clientId: 'test',
      clientSecret: 'test',
      tokens: { accessToken: 'test' },
    },
    fetchFn,
  });
  return { client, fetchFn };
}

// Parsing an object with a narrower schema can silently strip fields.
function camelCaseSample(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelCaseSample);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [toCamelCase(key), camelCaseSample(item)]),
  );
}

describe('League sessions with default validation', () => {
  it('preserves heat settings before registration opens and while it is open', async () => {
    const { client } = withResponse(customerHeats);
    const result = await client.league.custLeagueSessions();
    deepStrictEqual(result, camelCaseSample(customerHeats));
    expect(
      result.sessions.some((s) => s.heatSesInfo && !s.openRegExpires && !s.sessionId),
    ).toBeTrue();
    expect(result.sessions.some((s) => s.heatSesInfo?.description && s.sessionId)).toBeTrue();
  });

  it('preserves scheduled sessions, non-heat results and winners with an ID only', async () => {
    const { client } = withResponse(leagueSessions);
    const result = await client.league.seasonSessions({
      leagueId: leagueSessions.league_id,
      seasonId: leagueSessions.season_id,
    });
    deepStrictEqual(result, camelCaseSample(leagueSessions));
    expect(result.sessions.some((s) => !s.hasResults && !s.sessionId && !s.winner)).toBeTrue();
    expect(result.sessions.some((s) => s.hasResults && !s.heatSesInfo)).toBeTrue();
    expect(result.sessions.some((s) => s.winner && !s.winner.name)).toBeTrue();
  });

  it('preserves short weather summaries and precipitation before a session', async () => {
    const { client } = withResponse(leagueWeather);
    const result = await client.league.seasonSessions({
      leagueId: leagueWeather.league_id,
      seasonId: leagueWeather.season_id,
    });
    deepStrictEqual(result, camelCaseSample(leagueWeather));
    const summaries = result.sessions.map((s) => s.weather.weatherSummary);
    expect(summaries.some((s) => s && s.tempHigh === undefined)).toBeTrue();
    expect(summaries.some((s) => s?.precipChanceBeforeSession !== undefined)).toBeTrue();
  });

  it('accepts a customer session with only the precipitation description and chance', async () => {
    const { client } = withResponse(customerWeather);
    const result = await client.league.custLeagueSessions();
    deepStrictEqual(result, camelCaseSample(customerWeather));
    expect(result.sessions[0].weather.weatherSummary).toEqual({
      maxPrecipRateDesc: expect.any(String),
      precipChance: expect.any(Number),
    });
  });

  it('accepts missing track configurations, absent images and null large logos', async () => {
    const { client } = withResponse(customerSessions);
    const result = await client.league.custLeagueSessions();
    deepStrictEqual(result, camelCaseSample(customerSessions));
    expect(result.sessions.some((s) => s.track.configName === undefined)).toBeTrue();
    expect(result.sessions.some((s) => !s.image)).toBeTrue();
    expect(result.sessions.some((s) => s.image?.largeLogo === null)).toBeTrue();
  });
});

describe('Current season and driver registrations with default validation', () => {
  it('returns the year and quarter lookup values as strings', async () => {
    const { client, fetchFn } = withResponse(season);
    const result = await client.lookup.currentSeason();
    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://members-ng.iracing.com/data/lookup/current_season',
    );
    deepStrictEqual(result, camelCaseSample(season));
    for (const tag of ['year', 'quarter']) {
      const lookup = result.find((item) => item.tag === tag)?.lookups[0];
      expect(lookup?.lookupType).toBe(`CUR_SEA_${tag.toUpperCase()}`);
      expect(lookup?.lookupValues[0].value).toMatch(/^\d+$/);
    }
  });

  const rosters = { singleDriver, drivers, missingFlair, teams, empty };
  for (const [variant, sample] of Object.entries(rosters)) {
    it(`maps subsession_id and preserves the ${variant} response`, async () => {
      const { client, fetchFn } = withResponse(sample);
      const result = await client.session.regDriversList({ subsessionId: sample.subsession_id });
      expect(fetchFn.mock.calls[0][0]).toBe(
        `https://members-ng.iracing.com/data/session/reg_drivers_list?subsession_id=${sample.subsession_id}`,
      );
      deepStrictEqual(result, camelCaseSample(sample));
    });
  }

  it('rejects a missing or non-numeric subsession ID before making a request', async () => {
    const { client, fetchFn } = withResponse(empty);
    // @ts-expect-error Check the runtime guard for JavaScript callers.
    await rejects(client.session.regDriversList({}));
    // @ts-expect-error Check the runtime guard for JavaScript callers.
    await rejects(client.session.regDriversList({ subsessionId: '123' }));
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
