#!/usr/bin/env tsx
import * as fs from 'node:fs';
import * as path from 'node:path';
import { requestPasswordLimitedToken } from '../src/auth/flows/password-limited';
import { sampleEndpoint, writeSample } from './sample-data';
import { officialSeries, preferActiveSeries, type OfficialSeries } from './sample-series';

type Pair = { seasonId: number; carClassId: number };

const DOCS_ENDPOINT = 'https://members-ng.iracing.com/data/stats/season_team_standings';
const DEFAULT_SAMPLE_PATH = 'samples/stats.season_team_standings.json';

function parseNumberList(raw: string | undefined): number[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value));
}

function getArg(name: string): string | undefined {
  const args = process.argv.slice(2);
  const inline = args.find((arg) => arg.startsWith(`--${name}=`));
  if (inline) {
    return inline.slice(name.length + 3);
  }

  const index = args.indexOf(`--${name}`);
  if (index >= 0 && args[index + 1] && !args[index + 1].startsWith('--')) {
    return args[index + 1];
  }

  return undefined;
}

function hasFlag(name: string): boolean {
  const args = process.argv.slice(2);
  return args.includes(`--${name}`);
}

function candidatePairs(samplesDir: string, seasonIds: number[], carClassIds: number[]): Pair[] {
  const pairs = new Map<string, Pair>();
  function add(seasonId: number, carClassId: number) {
    if (
      !Number.isSafeInteger(seasonId) ||
      seasonId <= 0 ||
      !Number.isSafeInteger(carClassId) ||
      carClassId <= 0
    )
      return;
    pairs.set(`${seasonId}|${carClassId}`, { seasonId, carClassId });
  }

  if (seasonIds.length && carClassIds.length) {
    for (const seasonId of seasonIds) {
      for (const carClassId of carClassIds) add(seasonId, carClassId);
    }
    return [...pairs.values()];
  }

  if (!fs.existsSync(samplesDir)) return [];
  const series: OfficialSeries[] = [];
  for (const file of fs.readdirSync(samplesDir)) {
    if (
      !file.endsWith('.json') ||
      !['series.seasons', 'series.season_list'].includes(sampleEndpoint(file))
    )
      continue;
    try {
      const response = JSON.parse(fs.readFileSync(path.join(samplesDir, file), 'utf8'));
      series.push(...officialSeries(response));
    } catch {
      // Ignore malformed sample files.
    }
  }
  for (const season of series.sort(preferActiveSeries)) {
    if (!season.team || (seasonIds.length && !seasonIds.includes(season.seasonId))) continue;
    for (const classId of season.classIds) {
      if (!carClassIds.length || carClassIds.includes(classId)) add(season.seasonId, classId);
    }
  }
  return [...pairs.values()];
}

function summarizePayload(payload: unknown): string {
  if (payload === null || payload === undefined) return 'empty payload';
  if (Array.isArray(payload)) return `array(${payload.length})`;
  if (typeof payload === 'object') {
    return `object with ${Object.keys(payload).length} keys`;
  }
  return typeof payload;
}

async function fetchEndpoint(
  accessToken: string,
  seasonId: number,
  carClassId: number,
  raceWeekNum?: number,
): Promise<{ ok: boolean; status: number; payload?: unknown }> {
  const url = new URL(DOCS_ENDPOINT);
  url.searchParams.set('season_id', String(seasonId));
  url.searchParams.set('car_class_id', String(carClassId));
  if (raceWeekNum !== undefined) {
    url.searchParams.set('race_week_num', String(raceWeekNum));
  }

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    return { ok: false, status: response.status };
  }

  const json = await response.json();

  if (json && typeof json === 'object' && typeof json.link === 'string') {
    const s3Response = await fetch(json.link);
    if (!s3Response.ok) {
      return { ok: false, status: s3Response.status };
    }

    return { ok: true, status: response.status, payload: await s3Response.json() };
  }

  return { ok: true, status: response.status, payload: json };
}

async function main(): Promise<void> {
  const clientId = process.env.IRACING_CLIENT_ID;
  const clientSecret = process.env.IRACING_CLIENT_SECRET;
  const username = process.env.IRACING_USERNAME;
  const password = process.env.IRACING_PASSWORD;

  if (!clientId || !clientSecret || !username || !password) {
    throw new Error(
      'IRACING_CLIENT_ID, IRACING_CLIENT_SECRET, IRACING_USERNAME, and IRACING_PASSWORD are required',
    );
  }

  const seasonIds = parseNumberList(getArg('season-ids'));
  const carClassIds = parseNumberList(getArg('car-class-ids'));
  const raceWeekNumsArg = parseNumberList(getArg('race-week-nums'));
  const raceWeekNums =
    raceWeekNumsArg.length > 0 ? raceWeekNumsArg : [undefined as unknown as number, -1, 0, 1];
  const samplesDir = getArg('samples-dir') || 'samples';
  const limit = Number(getArg('limit') || '12');
  const saveSample = hasFlag('save-sample');
  const outputPath = getArg('output') || DEFAULT_SAMPLE_PATH;

  const probePairs = candidatePairs(samplesDir, seasonIds, carClassIds).slice(
    0,
    Math.max(1, limit),
  );
  if (probePairs.length === 0) {
    throw new Error(
      'No candidate season/car_class pairs found. Pass --season-ids and --car-class-ids.',
    );
  }

  console.log(`Docs endpoint: ${DOCS_ENDPOINT}`);
  console.log(`Trying ${probePairs.length} season/car_class pair(s)`);
  console.log(
    `Race week candidates: ${raceWeekNums.map((n) => (n === undefined ? 'omitted' : String(n))).join(', ')}`,
  );

  const token = await requestPasswordLimitedToken({
    clientId,
    clientSecret,
    username,
    password,
    fetchFn: fetch,
  });

  for (const pair of probePairs) {
    for (const raceWeekNum of raceWeekNums) {
      const descriptor = `season_id=${pair.seasonId}, car_class_id=${pair.carClassId}, race_week_num=${raceWeekNum === undefined ? '<omitted>' : raceWeekNum}`;
      try {
        const result = await fetchEndpoint(
          token.access_token,
          pair.seasonId,
          pair.carClassId,
          raceWeekNum,
        );
        if (!result.ok) {
          console.log(`FAIL  [${result.status}] ${descriptor}`);
          continue;
        }

        console.log(`PASS  [${result.status}] ${descriptor}`);
        if (result.payload !== undefined) {
          console.log(`      ${summarizePayload(result.payload)}`);
        }

        if (saveSample && result.payload !== undefined) {
          fs.mkdirSync(path.dirname(outputPath), { recursive: true });
          const action = writeSample(outputPath, 'stats.season_team_standings', result.payload);
          console.log(`      Sample ${action} at ${outputPath}`);
        }
        return;
      } catch {
        console.log(`ERROR ${descriptor}`);
      }
    }
  }

  console.log('No successful payload found.');
}

main().catch(() => {
  console.error('Could not start the probe. Check your credentials and season/car class pairs.');
  process.exit(1);
});
