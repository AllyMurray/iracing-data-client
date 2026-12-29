import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateZodSchemaFromSample } from '../../scripts/generate-sdk/schema-generator';
import { generateSectionTypes } from '../../scripts/generate-sdk/section-types-generator';
import { toCamelCase } from '../../scripts/generate-sdk/utils';
import { sanitiseSample, writeSample } from '../../scripts/sample-data';
import { IRacingClient } from '../client';

function run(
  script: string,
  args: string[],
  expectedStatus = 0,
  env: Record<string, string> = {},
): string {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [
      '--no-env-file',
      '--preload',
      './build-tests/fixtures/sample-api.mjs',
      `scripts/${script}.ts`,
      ...args,
    ],
    {
      encoding: 'utf8',
      env: {
        IRACING_CLIENT_ID: 'test',
        IRACING_CLIENT_SECRET: 'test',
        IRACING_USERNAME: 'test@example.invalid',
        IRACING_PASSWORD: 'test',
        ...env,
      },
    },
  );
  expect(status).toBe(expectedStatus);
  expect(stdout + stderr).not.toMatch(
    /812345|923456|Hidden Name|Hidden Owner|private-error|secret-link/,
  );
  return stdout + stderr;
}

describe('API sample sanitisation', () => {
  it('preserves shapes and joins without changing the source or relying on scrape order', () => {
    const response = {
      success: true,
      owner_id: 7005,
      cust_ids: [7005, 9012],
      members: [
        { cust_id: 7005, display_name: 'Hidden Name', nick_name: null, club: '' },
        { cust_id: 9012, display_name: 'Other Name', nick_name: 'Nickname', club: 'Club' },
      ],
      winner_id: 9012,
      winner_name: 'Other Name',
      host_cust_id: '7005',
      new_field: { label: 'Unrecognised data', number: 88, enabled: true },
      chunk_info: {
        base_download_url: 'https://private.invalid/7005/',
        chunk_file_names: ['7005.json?X-Amz-Signature=secret'],
      },
    };
    const original = structuredClone(response);
    const sample = sanitiseSample('new.endpoint', response);
    expect(response).toEqual(original);
    expect(sample).toMatchObject({
      success: true,
      owner_id: -1,
      cust_ids: [-1, -2],
      members: [
        { cust_id: -1, display_name: 'Driver 1', nick_name: null, club: '' },
        { cust_id: -2, display_name: 'Driver 2', nick_name: 'Driver 2', club: 'Club' },
      ],
      winner_id: -2,
      winner_name: 'Driver 2',
      host_cust_id: '-1',
      new_field: response.new_field,
      chunk_info: {
        base_download_url: 'https://example.invalid/',
        chunk_file_names: ['chunk.json'],
      },
    });
    expect(JSON.stringify(sample)).not.toMatch(/7005|9012|Name|Private|private\.invalid|secret/);
    expect(sanitiseSample('new.endpoint', sample)).toEqual(sample);
    expect(generateZodSchemaFromSample(sample, 'Test')).toBe(
      generateZodSchemaFromSample(original, 'Test'),
    );
  });

  it('preserves member lookups in the JSON and SDK when numeric keys sort in a different order', async () => {
    const response = {
      cust_ids: [9807, 4321],
      host_cust_id: '9807',
      member_map: { '4321': { cust_id: 4321 }, '9807': { cust_id: 9807 } },
      count_by_car_id: { '4321': 1 },
    };
    const sample = sanitiseSample('member.get', response);
    const { cust_ids: ids } = sample as { cust_ids: number[] };
    const [first, second] = ids;
    expect(new Set(ids).size).toBe(2);
    expect(ids.every((id) => Number.isSafeInteger(id) && !response.cust_ids.includes(id))).toBe(
      true,
    );
    expect(sample).toEqual({
      cust_ids: [first, second],
      host_cust_id: String(first),
      member_map: { [second]: { cust_id: second }, [first]: { cust_id: first } },
      count_by_car_id: response.count_by_car_id,
    });
    expect(sanitiseSample('member.get', sample)).toEqual(sample);
    expect(generateZodSchemaFromSample(sample, 'Test')).toBe(
      generateZodSchemaFromSample(response, 'Test'),
    );
    const client = new IRacingClient({
      auth: {
        type: 'authorization-code',
        clientId: 'test',
        clientSecret: 'test',
        tokens: { accessToken: 'test' },
      },
      fetchFn: async () => Response.json(sample),
    });
    const mapped = await client.get<{
      custIds: number[];
      memberMap: Record<string, { custId: number }>;
    }>('https://members-ng.iracing.com/data/member/get');
    for (const id of mapped.custIds) expect(mapped.memberMap[id]?.custId).toBe(id);
  });

  it('assigns aliases from member records before replacing references in text and URLs', () => {
    const sample = sanitiseSample('team.get', {
      description: 'Club 923456',
      image_url: 'https://example.org/avatar/7005/',
      members: [{ cust_id: 812345 }, { cust_id: 923456 }],
      member_map: { '7005': { points: 25 } },
    });
    expect(sample).toEqual({
      description: 'Club -2',
      image_url: 'https://example.invalid/',
      members: [{ cust_id: -1 }, { cust_id: -2 }],
      member_map: { [Number.MAX_SAFE_INTEGER - 3]: { points: 25 } },
    });
    expect(sanitiseSample('team.get', sample)).toEqual(sample);
  });

  it('uses the map key for names when records omit IDs or store the name directly', () => {
    const response = [
      {
        member_map: { '7002': { name: 'Hidden Name' }, '9003': { name: 'Other Name' } },
        driver_names: { '7002': 'Hidden Name', '9003': 'Other Name' },
      },
      {
        member_map: { '9003': { display_name: 'Other Name' } },
        driver_names: { '9003': 'Other Name' },
      },
    ];
    const sample = sanitiseSample('member.get', response);
    const first = Number.MAX_SAFE_INTEGER - 1;
    const second = Number.MAX_SAFE_INTEGER - 2;
    expect(sample).toEqual([
      {
        member_map: { [first]: { name: 'Driver 1' }, [second]: { name: 'Driver 2' } },
        driver_names: { [first]: 'Driver 1', [second]: 'Driver 2' },
      },
      {
        member_map: { [second]: { display_name: 'Driver 2' } },
        driver_names: { [second]: 'Driver 2' },
      },
    ]);
    expect(sanitiseSample('member.get', sample)).toEqual(sample);
    const schema = generateZodSchemaFromSample(sample, 'Test');
    expect(schema).toBe(generateZodSchemaFromSample(response, 'Test'));
    expect(schema).toContain('memberMap: z.record(z.string(), z.object(');
    expect(schema).toContain('driverNames: z.record(z.string(), z.string())');
    expect(sanitiseSample('member.get', { member_map: { '7002': 'Hidden Name' } })).toEqual({
      member_map: { [first]: 'Driver 1' },
    });
  });

  it('keeps racing data, non-member names, unsigned URLs and ordinary numeric keys', () => {
    const response = {
      team_id: -232,
      team_name: 'North Team',
      farm: { display_name: 'Europe' },
      licenses: [{ group_id: 3, irating: 1590, safety_rating: 2.45 }],
      recent_awards: [{ name: 'First Win', award_id: 120, cust_id: 812345 }],
      count_by_car_id: { '135': 19 },
      cars: [{ car_name: 'Test Car', max_pct_fuel_fill: 95 }],
      url: 'https://example.org/results?week=2',
      chunk_file_names: ['race.json'],
      start_time: '2025-10-25T12:00:00Z',
    };
    expect(sanitiseSample('member.profile', response)).toEqual({
      ...response,
      recent_awards: [{ ...response.recent_awards[0], cust_id: -1 }],
    });
    const team = { cust_id: -232, team_id: -232 };
    expect(sanitiseSample('results.search_hosted', team)).toEqual(team);
  });

  it('recognises customer ID spellings and links that identify a member on their own', () => {
    const data = {
      members: [
        { custid: 1001, username: 'First Member' },
        { customer_id: 1002, display_name: 'Second Member' },
        { iracing_cust_id: 1001, iracing_name: 'First Member' },
      ],
      profile_url: 'https://example.org/profile?custid=1003',
    };
    expect(sanitiseSample('member.get', data)).toEqual({
      members: [
        { custid: -1, username: 'Driver 1' },
        { customer_id: -2, display_name: 'Driver 2' },
        { iracing_cust_id: -1, iracing_name: 'Driver 1' },
      ],
      profile_url: 'https://example.invalid/',
    });
  });

  it('replaces member-authored text even when a named driver is absent from the response', () => {
    const session = {
      session_name: 'Hosted by HIDDEN NAME',
      session_desc: 'https://example.org/ with Hidden Name and 812345',
      session_id: 1234,
    };
    const sample = sanitiseSample('hosted.sessions', { sessions: [session] });
    expect(sample).toEqual({
      sessions: [
        {
          session_name: 'Sample session',
          session_desc: 'Sample session description',
          session_id: 1234,
        },
      ],
    });
    expect(sanitiseSample('hosted.sessions', sample)).toEqual(sample);
    expect(sanitiseSample('team.get', { about: '', message: null })).toEqual({
      about: '',
      message: null,
    });
  });

  it('aliases league and team titles even when they name unlisted members', () => {
    const sample = sanitiseSample('league.directory', {
      about: 'Contact Another Driver for registration',
      message: 'Contact 812345',
      league_name: 'https://example.org/ Hidden NAME and Unlisted Driver League',
      owner: { display_name: 'Hidden Name', cust_id: 812345 },
    });
    expect(sample).toEqual({
      about: 'Sample description',
      message: 'Sample message',
      league_name: 'Sample League 2',
      owner: { display_name: 'Driver 1', cust_id: -1 },
    });
    expect(sanitiseSample('league.directory', sample)).toEqual(sample);
    expect(
      sanitiseSample('team.membership', [
        { team_name: 'Team Hidden Name', team_id: -45, default_team: true },
        { team_name: 'Unlisted Driver 923456', team_id: -56, default_team: false },
      ]),
    ).toEqual([
      { team_name: 'Team Driver 1', team_id: -45, default_team: true },
      { team_name: 'Sample Team 2', team_id: -56, default_team: false },
    ]);
  });

  it('masks custom scoring text and season summaries while preserving official definitions', () => {
    const official = { iracing_system: true, name: 'Standard', description: 'Official points' };
    const custom = { iracing_system: false, name: 'Hidden Name', description: 'Contact 923456' };
    const sample = sanitiseSample('league.get_points_systems', {
      points_systems: [official, custom],
    });
    expect(sample).toEqual({
      points_systems: [
        official,
        {
          iracing_system: false,
          name: 'Sample points system',
          description: 'Sample scoring rules',
        },
      ],
    });
    expect(sanitiseSample('league.get_points_systems', sample)).toEqual(sample);
    expect(
      sanitiseSample('league.seasons', {
        seasons: [{ points_system_name: custom.name, points_system_desc: custom.description }],
      }),
    ).toEqual({
      seasons: [
        { points_system_name: 'Sample points system', points_system_desc: 'Sample scoring rules' },
      ],
    });
  });

  it('removes member references from heat settings, season names and nested setup filenames', () => {
    const session = {
      host: { display_name: 'Hidden Name', cust_id: 812345 },
      league_season_name: 'Hidden Name 812345',
      heat_ses_info: {
        heat_info_name: 'Heat for Hidden Name 812345',
        description: 'Contact Hidden Owner 923456',
        heat_laps: 12,
      },
      cars: [
        { race_setup_filename: '812345-Hidden Name.sto', qual_setup_filename: 'Hidden Owner.sto' },
        { race_setup_filename: null, qual_setup_filename: '' },
      ],
    };
    for (const endpoint of [
      'hosted.sessions',
      'hosted.combined_sessions',
      'league.cust_league_sessions',
      'league.season_sessions',
    ]) {
      const response = { sessions: [session] };
      const sample = sanitiseSample(endpoint, response);
      expect(sample).toEqual({
        sessions: [
          {
            host: { display_name: 'Driver 1', cust_id: -1 },
            league_season_name: 'Sample league season',
            heat_ses_info: {
              heat_info_name: 'Sample heat',
              description: 'Sample heat description',
              heat_laps: 12,
            },
            cars: [
              {
                race_setup_filename: 'sample-race.sto',
                qual_setup_filename: 'sample-qualifying.sto',
              },
              { race_setup_filename: null, qual_setup_filename: '' },
            ],
          },
        ],
      });
      expect(sanitiseSample(endpoint, sample)).toEqual(sample);
      expect(generateZodSchemaFromSample(sample, 'Test')).toBe(
        generateZodSchemaFromSample(response, 'Test'),
      );
    }
    expect(
      sanitiseSample('league.seasons', { seasons: [{ season_name: 'Hidden Owner 923456' }] }),
    ).toEqual({
      seasons: [{ season_name: 'Sample league season' }],
    });
    const official = {
      season_name: 'Official Series',
      heat_ses_info: { heat_info_name: 'Sprint', description: 'Ten laps' },
    };
    expect(sanitiseSample('series.seasons', [official])).toEqual([official]);
  });

  it('masks account balances and login times while preserving their types', () => {
    const member = {
      last_login: '2031-02-01T12:34:56Z',
      account: { ir_dollars: 12.5, ir_credits: 8, status: 'active' },
    };
    const sample = sanitiseSample('member.info', member);
    expect(sample).toEqual({
      last_login: '2000-01-01T00:00:00Z',
      account: { ir_dollars: 0, ir_credits: 0, status: 'active' },
    });
    expect(sanitiseSample('member.info', sample)).toEqual(sample);
    expect(sanitiseSample('member.profile', { member_info: member })).toEqual({
      member_info: sample,
    });
    expect(sanitiseSample('member.get', { members: [member, { last_login: null }] })).toEqual({
      members: [sample, { last_login: null }],
    });
    expect(
      sanitiseSample('member.info', { account: { irDollars: '27.00', irCredits: null } }),
    ).toEqual({
      account: { irDollars: '0', irCredits: null },
    });
  });

  it('masks a driver ID repeated in a lap-data group ID and unsigned path', () => {
    const lap = {
      chunk_info: { base_download_url: 'https://example.org/laps/812345/' },
      group_id: 812345,
      cust_id: 812345,
      name: 'Hidden Name',
      best_lap_time: 952100,
    };
    expect(sanitiseSample('results.lap_data', lap)).toEqual({
      chunk_info: { base_download_url: 'https://example.invalid/' },
      group_id: -1,
      cust_id: -1,
      name: 'Driver 1',
      best_lap_time: 952100,
    });
  });

  it('keeps nested winners and team aliases consistent without changing unrelated IDs', () => {
    const league = sanitiseSample('league.season_sessions', {
      sessions: [
        {
          winner: { id: 923456, name: 'Hidden Name', helmet: { id: 32 } },
          winner_id: 923456,
          winner_name: 'Hidden Name',
        },
      ],
    });
    expect(league).toEqual({
      sessions: [
        {
          winner: { id: -1, name: 'Driver 1', helmet: { id: 32 } },
          winner_id: -1,
          winner_name: 'Driver 1',
        },
      ],
    });
    expect(sanitiseSample('league.season_sessions', league)).toEqual(league);

    const teams = sanitiseSample('results.get', [
      {
        team_id: -40,
        display_name: 'Hidden Owner',
        driver_results: [{ team_id: -40, cust_id: 812345, display_name: 'Hidden Name' }],
      },
      { team_id: -41, display_name: 'Another Owner' },
      { team_id: -40, display_name: 'Hidden Owner' },
    ]);
    expect(teams).toEqual([
      {
        team_id: -40,
        display_name: 'Sample Team 2',
        driver_results: [{ team_id: -40, cust_id: -1, display_name: 'Driver 1' }],
      },
      { team_id: -41, display_name: 'Sample Team 3' },
      { team_id: -40, display_name: 'Sample Team 2' },
    ]);
    expect(sanitiseSample('results.get', teams)).toEqual(teams);
    expect(
      sanitiseSample('league.membership', {
        rules: 'Ask Hidden Name',
        ai_roster_name: 'Hidden Owner',
      }),
    ).toEqual({
      rules: 'Sample league rules',
      ai_roster_name: 'Sample AI roster',
    });
  });

  it('infers typed numeric dictionaries and arrays populated only in later rows', () => {
    const source = generateZodSchemaFromSample(
      {
        sessions: [
          { count_by_car_id: {}, car_classes: {}, race_week_car_class_ids: [], pace_car_id: null },
          {
            count_by_car_id: { 12: 2 },
            car_classes: { 13: { car_class_id: 13 } },
            race_week_car_class_ids: [13],
            pace_car_id: null,
          },
          {
            count_by_car_id: { 14: 1 },
            car_classes: { 15: { car_class_id: 15, short_name: 'GT' } },
            race_week_car_class_ids: [],
            pace_car_id: null,
          },
        ],
      },
      'Test',
    );
    expect(source).toContain('countByCarId: z.record(z.string(), z.number())');
    expect(source).toContain('carClasses: z.record(z.string(), z.object(');
    expect(source).toContain('shortName: z.optional(z.string())');
    expect(source).toContain('raceWeekCarClassIds: z.array(z.number())');
    expect(source).toContain('paceCarId: z.nullable(z.number())');
    expect(source).not.toMatch(/\b(?:12|13|14|15):/);
  });

  it('uses observed ID types before the all-null numeric fallback in either order', () => {
    const present = { cust_id: '111', externalId: '', team_id: 0, pace_car_id: null };
    const missing = { cust_id: null, externalId: null, team_id: null, pace_car_id: null };
    for (const rows of [
      [present, missing],
      [missing, present],
    ]) {
      const byId = { 1: rows[0], 2: rows[1] };
      const nested = { 1: { driver: rows[0] }, 2: { driver: rows[1] } };
      for (const sample of [
        rows,
        { entries: rows },
        byId,
        { entries: byId },
        nested,
        { entries: nested },
      ]) {
        const schema = generateZodSchemaFromSample(sample, 'Test');
        // Top-level ID dictionaries also allow missing fields.
        const type = (value: string) => (sample === byId ? `z.optional(${value})` : value);
        expect(schema).toContain(`custId: ${type('z.nullable(z.string())')}`);
        expect(schema).toContain(`externalId: ${type('z.nullable(z.string())')}`);
        expect(schema).toContain(`teamId: ${type('z.nullable(z.number())')}`);
        expect(schema).toContain(`paceCarId: ${type('z.nullable(z.number())')}`);
      }
    }
  });

  it('masks the lap driver, group and download path independently of cust_id', () => {
    const lap = {
      name: 'Hidden Name',
      chunk_info: { base_download_url: 'https://example.org/laps/812345/' },
      licenses: [{ group_id: 3 }],
      best_lap_time: 952100,
    };
    const safe = {
      ...lap,
      name: 'Driver 1',
      chunk_info: { base_download_url: 'https://example.invalid/' },
    };
    for (const fields of [{}, { cust_id: null }]) {
      const sample = sanitiseSample('results.lap_data', { ...lap, ...fields, group_id: 812345 });
      expect(sample).toEqual({ ...safe, ...fields, group_id: -1 });
      expect(sanitiseSample('results.lap_data', sample)).toEqual(sample);
    }
    expect(sanitiseSample('results.lap_data', lap)).toEqual(safe);
    expect(sanitiseSample('results.lap_data', { ...lap, group_id: -232 })).toEqual({
      ...safe,
      group_id: -232,
    });
  });

  it('keeps catalogue and standings metadata while removing signed URLs and member fields', () => {
    const data = {
      season_id: 5001,
      car_class_ids: [123],
      series_name: 'Test Series',
      weather_url: 'https://weather.invalid/?X-Amz-Credential=private',
      allowed_season_members: [{ cust_id: 8473, display_name: 'Hidden Name' }],
    };
    const sample = sanitiseSample('series.seasons', data);
    expect(sample).toEqual({
      season_id: 5001,
      car_class_ids: [123],
      series_name: 'Test Series',
      weather_url: 'https://example.invalid/',
      allowed_season_members: [{ cust_id: -1, display_name: 'Driver 1' }],
    });
    expect(sanitiseSample('series.seasons', sample)).toEqual(sample);
  });

  it('uses only CSV column names, even for reordered columns and multiline data', () => {
    const csv = {
      _contentType: 'csv',
      _rawData: 'CUSTID,EXTRA,DRIVER\r\n7005,private,"Hidden,\r\nName"\r\n9012,secret,Other',
    };
    const sample = sanitiseSample('driver_stats_by_category.road', csv);
    expect(sample).toEqual({
      _contentType: 'csv',
      _rawData: 'CUSTID,EXTRA,DRIVER\n-1,0,Driver 1\n',
    });
    expect(sanitiseSample('driver_stats_by_category.road', sample)).toEqual(sample);
    expect(() =>
      sanitiseSample('driver_stats_by_category.road', {
        ...csv,
        _rawData: 'Hidden Name,7005',
      }),
    ).toThrow('Unexpected CSV header');
  });

  it('checks and converts variants offline, without printing or modifying raw data in check mode', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      const file = join(dir, 'member.get_var2.json');
      const named = join(dir, 'league.season_sessions_var_winner.json');
      const hosted = join(dir, 'hosted.sessions.json');
      const input = JSON.stringify({ cust_id: 923456, display_name: 'Hidden Name' });
      writeFileSync(file, input);
      writeFileSync(named, JSON.stringify({ winner: { id: 923456, name: 'Hidden Name' } }));
      writeFileSync(
        hosted,
        JSON.stringify({
          sessions: [{ cars: [{ race_setup_filename: 'Hidden Name 923456.sto' }] }],
        }),
      );
      const report = run('sanitise-samples', ['--check', dir], 1);
      expect(report).toContain('member.get_var2.json');
      expect(report).toContain('league.season_sessions_var_winner.json');
      expect(report).toContain('hosted.sessions.json');
      expect(readFileSync(file, 'utf8')).toBe(input);
      run('sanitise-samples', [dir]);
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
        cust_id: -1,
        display_name: 'Driver 1',
      });
      expect(JSON.parse(readFileSync(named, 'utf8'))).toEqual({
        winner: { id: -1, name: 'Driver 1' },
      });
      expect(readFileSync(hosted, 'utf8')).not.toMatch(/Hidden Name|923456/);
      run('sanitise-samples', ['--check', dir]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the last good fixture if a refresh gets unexpected CSV content', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      const endpoint = 'driver_stats_by_category.road';
      const file = join(dir, `${endpoint}.json`);
      writeSample(file, endpoint, {
        _contentType: 'csv',
        _rawData: 'DRIVER,CUSTID\nDriver 1,-1\n',
      });
      const original = readFileSync(file, 'utf8');
      run('scrape-api-samples', ['docs/api/index.json', dir, '--force', '--only', endpoint], 1);
      expect(readFileSync(file, 'utf8')).toBe(original);
      const summary = JSON.parse(readFileSync(join(dir, '_scrape_summary.json'), 'utf8'));
      expect(summary.failed).toEqual([{ endpoint, error: 'Unexpected CSV header' }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('retains populated arrays for inference but accepts removed or changed fields', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      const endpoint = 'stats.member_recent_races';
      const file = join(dir, `${endpoint}.json`);
      const read = () => JSON.parse(readFileSync(file, 'utf8'));
      writeFileSync(
        file,
        JSON.stringify({
          cust_id: 812345,
          races: [{ winner_name: 'Hidden Name', winner_group_id: 923456 }],
        }),
      );
      expect(writeSample(file, endpoint, { cust_id: 0, races: [] })).toBe('retained');
      expect(read()).toEqual({
        cust_id: -1,
        races: [{ winner_name: 'Driver 2', winner_group_id: -2 }],
      });
      expect(writeSample(file, endpoint, { races: [], success: true })).toBe('saved');
      expect(read()).toEqual({ races: [], success: true });
      writeSample(file, endpoint, [{ cust_id: 923456 }]);
      expect(writeSample(file, endpoint, [])).toBe('retained');
      expect(read()).toEqual([{ cust_id: -1 }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('retains nested list types unless another part of the response shape changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      const file = join(dir, 'sample.json');
      const read = () => JSON.parse(readFileSync(file, 'utf8'));
      const standings = { standings: { driver_standings: [{ points: 5 }] }, season_id: 12 };
      writeSample(file, 'league.season_standings', standings);
      expect(
        writeSample(file, 'league.season_standings', {
          standings: { driver_standings: [] },
          season_id: 13,
        }),
      ).toBe('retained');
      expect(read()).toEqual(standings);

      const endpoint = 'results.get';
      const before = {
        session_results: [
          { simsession_number: -1, results: [] },
          { simsession_number: 0, results: [{ cust_id: 923456, points: 25 }] },
        ],
      };
      writeSample(file, endpoint, before);
      const empty = { session_results: [{ simsession_number: 0, results: [] }] };
      expect(writeSample(file, endpoint, empty)).toBe('retained');
      expect(generateZodSchemaFromSample(read(), 'Test')).toBe(
        generateZodSchemaFromSample(before, 'Test'),
      );
      for (const session of [
        { results: [] },
        { results: [], simsession_number: '0' },
        { results: [], simsession_number: null },
        { results: [], simsession_number: 0, new_field: true },
      ]) {
        writeSample(file, endpoint, before);
        const next = { session_results: [session] };
        expect(writeSample(file, endpoint, next)).toBe('saved');
        expect(read()).toEqual(next);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    'season_qualify_results',
    'season_supersession_standings',
    'season_tt_results',
    'season_tt_standings',
  ])('keeps the download types when stats.%s returns an empty page', async (name) => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      const endpoint = `stats.${name}`;
      const file = join(dir, `${endpoint}.json`);
      const fixture = (suffix: string) =>
        JSON.parse(
          readFileSync(join(import.meta.dir, '../../samples', `${endpoint}${suffix}.json`), 'utf8'),
        );
      const populated = fixture('');
      const empty = fixture('_var_empty');
      writeSample(file, endpoint, populated);
      writeSample(join(dir, `${endpoint}_var_empty.json`), endpoint, empty);
      expect(writeSample(file, endpoint, empty)).toBe('retained');
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(populated);
      const types = await generateSectionTypes('stats', [
        {
          section: 'stats',
          name,
          method: toCamelCase(endpoint),
          params: {},
          url: '',
          samplePath: file,
        },
      ]);
      expect(types).toContain('baseDownloadUrl: z.nullable(z.string())');
      expect(types).toContain('chunkFileNames: z.array(z.string())');

      // A real change, even within chunk_info, must still reach the generator.
      for (const chunk of [
        { ...empty.chunk_info, chunk_size: null },
        { ...empty.chunk_info, new_field: true },
        { ...empty.chunk_info, chunk_file_names: ['new.json'] },
      ]) {
        writeSample(file, endpoint, populated);
        const changed = { ...empty, chunk_info: chunk };
        expect(writeSample(file, endpoint, changed)).toBe('saved');
        expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(changed);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each(['league.cust_league_sessions', 'hosted.combined_sessions', 'hosted.sessions'])(
    'retains rare %s fields when only named variants contain sessions',
    async (endpoint) => {
      const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
      try {
        const samples = join(import.meta.dir, '../../samples');
        for (const file of readdirSync(samples).filter((f) => f.startsWith(endpoint + '_var_'))) {
          copyFileSync(join(samples, file), join(dir, file));
        }
        const [section, name] = endpoint.split('.');
        const samplePath = join(dir, endpoint + '.json');
        writeSample(samplePath, endpoint, { sessions: [] });
        const types = await generateSectionTypes(section, [
          { section, name, method: toCamelCase(endpoint), params: {}, url: '', samplePath },
        ]);
        expect(types).toContain('heatSesInfo: z.optional(z.object(');
        expect(types).toContain('description: z.optional(z.string())');
        expect(types).toContain('equalizeFuelFillTimes: z.optional(z.boolean())');
        expect(types).toContain('precipChanceBeforeSession: z.optional(z.number())');
        if (section === 'league') {
          expect(types).toContain('adaptiveAiDifficulty: z.optional(z.number())');
          expect(types).toContain('qualSetupFilename: z.optional(z.string())');
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  it('uses account defaults when member.info omits the ID and reports required IDs as missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      run(
        'scrape-api-samples',
        ['docs/api/index.json', dir, '--only=member.profile,member.get'],
        1,
        {
          OMIT_MEMBER_ID: '1',
        },
      );
      const summary = JSON.parse(readFileSync(join(dir, '_scrape_summary.json'), 'utf8'));
      expect(summary.success).toEqual(['member.profile']);
      expect(summary.failed).toEqual([
        { endpoint: 'member.get', error: 'No usable request parameters' },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('samples active registrations separately from completed results and honours an explicit subsession', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    const endpoint = 'session.reg_drivers_list';
    const read = (root: string, suffix = '') =>
      JSON.parse(readFileSync(join(root, `${endpoint}${suffix}.json`), 'utf8'));
    try {
      run(
        'scrape-api-samples',
        ['docs/api/index.json', dir, '--missing-only', `--only=${endpoint},results.lap_data`],
        0,
        {
          ACTIVE_SESSIONS: '1',
        },
      );
      expect(read(dir)).toEqual({ success: true, subsession_id: 34567891, entries: [] });
      expect(read(dir, '_var2')).toEqual({
        success: true,
        subsession_id: 34567892,
        entries: [
          { cust_id: -1, display_name: 'Driver 1', team_id: -40, team_name: 'Sample Team 2' },
        ],
      });
      // Routine captures must leave the less common response shapes in place.
      const special = { success: true, subsession_id: 87654321, entries: [] };
      writeFileSync(join(dir, `${endpoint}_var_empty.json`), JSON.stringify(special));
      run('scrape-api-samples', ['docs/api/index.json', dir, '--force', `--only=${endpoint}`], 0, {
        ACTIVE_SESSIONS: '1',
      });
      expect(read(dir, '_var_empty')).toEqual(special);
      const target = join(dir, 'override');
      run('scrape-api-samples', ['docs/api/index.json', target, `--only=${endpoint}`], 0, {
        IRACING_SUBSESSION_ID: '98765432',
      });
      expect(read(target).subsession_id).toBe(98765432);
      expect(readdirSync(target).filter((file) => file.startsWith(endpoint))).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('honours lap session and team overrides before limiting participants and on discovery failure', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      const scrape = (endpoints: string, env: Record<string, string>) => {
        const log = run(
          'scrape-api-samples',
          ['docs/api/index.json', dir, '--force', '--only', endpoints],
          0,
          env,
        );
        expect(log).not.toMatch(/Variant \d+ failed/);
        return JSON.parse(readFileSync(join(dir, 'results.lap_data.json'), 'utf8'));
      };
      const session = { IRACING_SUBSESSION_ID: '98765432' };
      const team = { IRACING_TEAM_ID: '-32100' };
      expect(scrape('results.get,results.lap_data', session)).toEqual({
        cust_id: -1,
        name: 'Driver 1',
      });
      expect(scrape('results.lap_data', team)).toEqual({ team_id: -32100 });
      expect(scrape('results.lap_data', { ...session, ...team, NO_PARTICIPANTS: '1' })).toEqual({
        team_id: -32100,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15000);

  it('keeps explicit standings IDs and discovers a matching partner for a single override', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      const endpoint = 'stats.season_team_standings';
      const season = { IRACING_SEASON_ID: '5001' };
      const carClass = { IRACING_CAR_CLASS_ID: '123' };
      for (const env of [{ ...season, ...carClass }, season, carClass]) {
        const log = run(
          'scrape-api-samples',
          ['docs/api/index.json', dir, '--force', '--only', endpoint],
          0,
          env,
        );
        expect(log).not.toMatch(/Variant \d+ failed/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15000);

  it('keeps official season and class overrides out of every league request', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    const args = [
      'docs/api/index.json',
      dir,
      '--force',
      '--only',
      'stats.season_team_standings,league.season_sessions,league.season_standings,league.get_points_systems',
    ];
    const ids = { IRACING_SEASON_ID: '5001', IRACING_CAR_CLASS_ID: '123' };
    try {
      const log = run('scrape-api-samples', args, 0, ids);
      expect(log).toContain('Seeded from league.seasons');
      expect(log).not.toMatch(/Variant \d+ failed/);
      for (const file of readdirSync(dir).filter((f) =>
        /^league\.(season_standings|get_points_systems)/.test(f),
      )) {
        const params = JSON.parse(readFileSync(join(dir, file), 'utf8'));
        expect(params).toMatchObject({ league_id: '7058', season_id: '7002' });
        expect(params).not.toHaveProperty('car_class_id');
      }
      run('scrape-api-samples', args, 1, { ...ids, NO_LEAGUE_SEASONS: '1' });
      const summary = JSON.parse(readFileSync(join(dir, '_scrape_summary.json'), 'utf8'));
      expect(summary.failed.map((f: { endpoint: string }) => f.endpoint).sort()).toEqual([
        'league.season_sessions',
        'league.season_standings',
      ]);
      expect(summary.success).toContain('stats.season_team_standings');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('checks team and supersession eligibility on fallback without guessing unmatched pairs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    const team = 'stats.season_team_standings';
    const supersession = 'stats.season_supersession_standings';
    const driver = 'stats.season_driver_standings';
    const args = [
      'docs/api/index.json',
      dir,
      '--force',
      '--only',
      [driver, team, supersession].join(','),
    ];
    const read = (file: string) => JSON.parse(readFileSync(join(dir, file + '.json'), 'utf8'));
    try {
      run('scrape-api-samples', args, 0, { SEASON_VARIANTS: 'previous' });
      expect(read(driver)).toEqual({ season_id: '5003', car_class_id: '345' });
      expect(read(supersession)).toEqual({ season_id: '5002', car_class_id: '234' });
      const saved = read(team);
      const overrides: Record<string, string>[] = [
        {},
        { IRACING_SEASON_ID: '5003' },
        { IRACING_CAR_CLASS_ID: '345' },
      ];
      for (const override of overrides) {
        run('scrape-api-samples', args, 1, { SEASON_VARIANTS: 'solo', ...override });
        expect(read('_scrape_summary').failed).toEqual([
          { endpoint: supersession, error: 'No eligible season and car class pair' },
          { endpoint: team, error: 'No eligible season and car class pair' },
        ]);
        expect(read(team)).toEqual(saved);
        expect(read(supersession).season_id).toBe('5002');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses active series and league seasons, including the first quarter rollover', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    const endpoints = [
      'season.list',
      'series.seasons',
      'league.season_sessions',
      'member.get',
      'stats.season_driver_standings',
      'stats.season_team_standings',
      'stats.season_supersession_standings',
      'stats.season_tt_results',
      'stats.world_records',
    ];
    const read = (name: string) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
    try {
      const log = run(
        'scrape-api-samples',
        ['docs/api/index.json', dir, '--only', endpoints.join(',')],
        0,
        { SEASON_VARIANTS: '1' },
      );
      expect(log).not.toMatch(/Variant \d+ failed/);
      expect(read('season.list')).toEqual({ season_year: '2030', season_quarter: '1' });
      expect(read('stats.world_records_var2')).toMatchObject({
        season_year: '2030',
        season_quarter: '1',
      });
      expect(read('series.seasons')).toEqual({ include_series: 'true' });
      expect(read('series.seasons_var2')).toEqual({ season_year: '2029', season_quarter: '4' });
      expect(read('member.get').expanded).toBeFalse();
      expect(read('member.get_var2').expanded).toBeTrue();
      expect(read('league.season_sessions').sessions[0].winner).toEqual({
        id: -1,
        name: 'Driver 1',
      });
      expect(read('stats.season_driver_standings')).toEqual({
        season_id: '5003',
        car_class_id: '345',
      });
      expect(read('stats.season_supersession_standings')).toEqual({
        season_id: '5002',
        car_class_id: '234',
      });
      expect(read('stats.season_tt_results')).toEqual({
        season_id: '5003',
        car_class_id: '345',
        race_week_num: '0',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses populated discovery results and several real schedules on the first refresh', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    const schedules = (root: string) =>
      readdirSync(root)
        .filter((name) => name.startsWith('series.season_schedule'))
        .map((name) => JSON.parse(readFileSync(join(root, name), 'utf8')));
    try {
      run('scrape-api-samples', [
        'docs/api/index.json',
        dir,
        '--missing-only',
        '--only=stats.member_recent_races,results.lap_data,series.season_schedule',
      ]);
      const recent = JSON.parse(readFileSync(join(dir, 'stats.member_recent_races.json'), 'utf8'));
      expect(recent.races).toHaveLength(1);
      const all = schedules(dir);
      expect(all).toHaveLength(4);
      expect(all.some((sample) => sample.schedules[0].car_restrictions.length > 0)).toBe(true);
      const target = join(dir, 'target');
      run(
        'scrape-api-samples',
        ['docs/api/index.json', target, '--only=series.season_schedule'],
        0,
        {
          IRACING_SEASON_ID: '5002',
        },
      );
      expect(schedules(target).map((sample) => sample.season_id)).toEqual([5002]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15000);

  it('infers nested item types from later variants when the first schedule request fails', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    try {
      const endpoint = 'series.season_schedule';
      run('scrape-api-samples', ['docs/api/index.json', dir, '--only', endpoint], 0, {
        MISSING_FIRST_SCHEDULE: '1',
      });
      const files = readdirSync(dir)
        .filter((name) => name.startsWith(endpoint))
        .sort();
      expect(files).toEqual([2, 3, 4].map((n) => `${endpoint}_var${n}.json`));
      const types = await generateSectionTypes('series', [
        {
          section: 'series',
          name: 'season_schedule',
          method: 'seriesSeasonSchedule',
          params: {},
          url: '',
          responseType: 'SeriesSeasonScheduleResponse',
          samplePath: join(dir, files[0]),
        },
      ]);
      expect(types).toContain('carId: z.number()');
      expect(types).not.toContain('z.unknown()');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('probes only official team classes from the series catalogue unless both IDs are supplied', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    const probe = (...flags: string[]) =>
      run('probe-season-team-standings', ['--samples-dir', dir, ...flags]);
    try {
      const series = {
        season_id: 5001,
        car_class_ids: [123],
        official: true,
        active: true,
        max_team_drivers: 8,
      };
      writeFileSync(
        join(dir, 'league.season_sessions_var_weather.json'),
        JSON.stringify({ season_id: 9701, sessions: [{ cars: [{ car_class_id: 456 }] }] }),
      );
      expect(probe('--season-ids=5001', '--car-class-ids=123')).toContain('PASS');
      run('probe-season-team-standings', ['--samples-dir', dir], 1);
      writeFileSync(
        join(dir, 'series.seasons.json'),
        JSON.stringify([
          { ...series, season_id: 9000, max_team_drivers: 1 },
          { ...series, season_id: 9001, official: false },
          { ...series, season_id: 9100, active: false },
          series,
        ]),
      );
      writeFileSync(
        join(dir, 'series.season_list_var2.json'),
        JSON.stringify({ seasons: [series] }),
      );
      const report = probe();
      expect(report).toContain('Trying 2 season/car_class pair(s)');
      expect(report).toContain('PASS  [200] season_id=5001, car_class_id=123');
      expect(report).not.toMatch(/FAIL|ERROR/);
      expect(probe('--season-ids=5001')).toContain('Trying 1 season/car_class pair(s)');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refreshes from live participants when the saved results are skipped or excluded', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-samples-'));
    const read = (name: string) => readFileSync(join(dir, name), 'utf8');
    try {
      writeSample(join(dir, 'results.get.json'), 'results.get', {
        subsession_id: 34567890,
        season_id: 5001,
        car_class_id: 123,
        session_results: [{ results: [{ cust_id: 7005 }] }],
      });
      const scrape = (...flags: string[]) =>
        run('scrape-api-samples', ['docs/api/index.json', dir, ...flags]);
      scrape('--missing-only', '--only', 'results.get,results.lap_data');
      const sample = read('results.lap_data.json');
      expect(JSON.parse(sample)).toEqual({ cust_id: -1, name: 'Driver 1' });
      scrape('--force', '--only=results.lap_data');
      expect(read('results.lap_data.json')).toBe(sample);
      expect(JSON.parse(read('_scrape_summary.json')).success).toEqual(['results.lap_data']);
      const output = join(dir, 'stats.season_team_standings.json');
      run('probe-season-team-standings', [
        '--samples-dir',
        dir,
        '--season-ids=5001',
        '--car-class-ids=123',
        '--save-sample',
        '--output',
        output,
      ]);
      expect(JSON.parse(read('stats.season_team_standings.json'))).toEqual({
        owner_id: -1,
        csv_url: 'https://example.invalid/',
      });
      const logs = readdirSync(join(dir, 'logs')).map((file) => read(join('logs', file)));
      expect([...logs, sample, read('_scrape_summary.json')].join('')).not.toMatch(
        /812345|923456|Hidden Name|private-error|secret-link/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15000);
});
