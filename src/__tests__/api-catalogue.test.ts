import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compareCatalogues } from '../../scripts/api-catalogue';

const link = 'https://members-ng.iracing.com/data/league/season_sessions';
const session = { link, expirationSeconds: 900 };

describe('Data API catalogue', () => {
  it('ignores key order and equivalent optional parameter declarations', () => {
    const season = { type: 'number' };
    const before = {
      league: {
        get: { link },
        sessions: { ...session, parameters: { season } },
      },
    };
    const after = {
      league: {
        sessions: { parameters: { season: { required: false, ...season } }, ...session },
        get: { parameters: {}, link },
      },
    };
    expect(compareCatalogues(before, after)).toEqual({ before: 2, after: 2, changes: [] });
  });

  it('reports endpoint and expiry changes by stable raw name, including nested groups', () => {
    const before = { league: { season_sessions: session }, old: { group: { get: session } } };
    const after = {
      session: { reg_drivers_list: session },
      old: { group: {} },
      league: { season_sessions: { ...session, expirationSeconds: 60 } },
      lookup: { current_season: session },
    };
    expect(compareCatalogues(before, after)).toEqual({
      before: 2,
      after: 3,
      changes: [
        'Changed league.season_sessions.expirationSeconds (900 -> 60)',
        'Added endpoint lookup.current_season',
        'Removed endpoint old.group.get',
        'Added endpoint session.reg_drivers_list',
      ],
    });
  });

  it('shows parameter details and metadata keys without printing notes or URLs', () => {
    const before = {
      league: {
        get: {
          ...session,
          parameters: { old: { type: 'boolean' }, season_id: { type: 'number', required: true } },
        },
      },
    };
    const after = {
      league: {
        get: {
          link: link + '?token=private-token',
          note: ['private-body'],
          parameters: {
            new: { type: 'string' },
            season_id: { type: 'numbers', note: 'private-body' },
          },
        },
      },
    };
    expect(compareCatalogues(before, after).changes).toEqual([
      'Changed league.get.expirationSeconds (900 -> absent)',
      'Changed league.get.link',
      'Changed league.get.note',
      'Added parameter league.get.parameters.new',
      'Removed parameter league.get.parameters.old',
      'Changed league.get.parameters.season_id.note',
      'Changed league.get.parameters.season_id.required (true -> false)',
      'Changed league.get.parameters.season_id.type ("number" -> "numbers")',
    ]);
  });

  it('rejects empty, malformed or partial error payloads without reporting removals', () => {
    const valid = { league: { get: session } };
    for (const input of [
      null,
      [],
      {},
      { error: 'private-body' },
      { other: {} },
      { ...valid, other: { get: { link: 42 } } },
      { league: { get: { ...session, expirationSeconds: '900' } } },
      { league: { get: { ...session, parameters: { id: { type: 'number', required: 1 } } } } },
    ]) {
      expect(() => compareCatalogues(valid, input)).toThrow('Invalid or empty API catalogue');
      expect(() => compareCatalogues(input, valid)).toThrow('Invalid or empty API catalogue');
    }
  });
});

function run(script: string, args: string[], env: Record<string, string> = {}) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [
      '--no-env-file',
      '--preload',
      './build-tests/fixtures/catalogue-api.mjs',
      `scripts/${script}.ts`,
      ...args,
    ],
    { encoding: 'utf8', env },
  );
  expect(stdout + stderr).not.toMatch(/private-token|private-body|private-secret/);
  return { status, output: stdout + stderr };
}

describe('Catalogue command', () => {
  const account = { IRACING_USERNAME: 'test@example.invalid', IRACING_PASSWORD: 'private-secret' };
  const local = { ...account, IRACING_CLIENT_ID: 'test', IRACING_CLIENT_SECRET: 'private-secret' };
  const command = 'check-api-catalogue';

  it('can compare a local file without credentials or requests', () => {
    const { status, output } = run(command, ['--file', 'docs/api/index.json']);
    expect(status).toBe(0);
    expect(output).toContain('API catalogue matches');
    expect(output).not.toContain('Mock request');
  });

  it('fetches the live catalogue with a bearer token and distinguishes errors from changes', () => {
    expect(run(command, [], local).status).toBe(0);
    expect(run(command, [], { ...local, REPLY: 'changed' }).status).toBe(1);
    for (const reply of ['auth', 'http', 'malformed']) {
      const { status, output } = run(command, [], { ...local, REPLY: reply });
      expect(status).toBe(2);
      expect(output).not.toContain('Removed endpoint');
      if (reply === 'http') expect(output).toContain('HTTP 503');
    }
    expect(run(command, []).status).toBe(2);
  });

  it('uses one existing token after all keepalives and reports changes in the job summary', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iracing-catalogue-'));
    try {
      const summary = join(dir, 'summary.md');
      const env = {
        ...account,
        GITHUB_STEP_SUMMARY: summary,
        IRACING_KEEPALIVE_CLIENTS: JSON.stringify([
          { clientId: 'first', clientSecret: 'private-secret' },
          { enabled: false },
          { clientId: 'second', clientSecret: 'private-secret' },
        ]),
        REPLY: 'changed',
      };
      const { status, output } = run('keepalive-oauth-clients', ['--check-catalogue'], env);
      expect(status).toBe(1);
      expect(output.match(/Mock request .+/g)).toEqual([
        'Mock request /oauth2/token',
        'Mock request /data/member/info',
        'Mock request /oauth2/token',
        'Mock request /data/member/info',
        'Mock request /data/doc',
      ]);
      const report = readFileSync(summary, 'utf8');
      expect(report).toContain('Added endpoint synthetic.new_endpoint');
      expect(report).not.toMatch(/private-token|private-body|private-secret/);
      const plain = run('keepalive-oauth-clients', [], env);
      expect(plain.status).toBe(0);
      expect(plain.output).not.toContain('/data/doc');
      const partial = run('keepalive-oauth-clients', ['--check-catalogue'], {
        ...env,
        REPLY: 'first-failed',
      });
      expect(partial.status).toBe(1);
      expect(partial.output).toContain('API catalogue matches');
      expect(partial.output).toContain('1 of 2 enabled client pair(s) failed');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
