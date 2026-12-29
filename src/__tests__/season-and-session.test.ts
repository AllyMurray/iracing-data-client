import { describe, expect, it, mock } from 'bun:test';
import { deepStrictEqual, rejects } from 'node:assert/strict';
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
