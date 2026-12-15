import assert from 'node:assert/strict';
import { test } from 'node:test';
import { integrationCredentials, runIntegrationTests } from '../scripts/run-integration-tests.mjs';

// Synthetic credentials only: these tests never read .env or contact iRacing.
const account = { IRACING_USERNAME: 'test@example.invalid', IRACING_PASSWORD: 'test-password' };
const client = { clientId: 'test-client', clientSecret: 'test-secret' };
const configured = {
  ...account,
  IRACING_KEEPALIVE_CLIENTS: JSON.stringify([
    { enabled: false },
    client,
    { clientId: 'other', clientSecret: 'other-secret' },
  ]),
};

await test('uses the first enabled keepalive client with the configured account', () => {
  assert.deepEqual(integrationCredentials(configured), {
    ...account,
    IRACING_CLIENT_ID: client.clientId,
    IRACING_CLIENT_SECRET: client.clientSecret,
  });
});

await test('retains individual dotenvx credentials and rejects a partial pair', () => {
  const direct = { IRACING_CLIENT_ID: 'local-client', IRACING_CLIENT_SECRET: 'local-secret' };
  assert.deepEqual(integrationCredentials({ ...configured, ...direct }), { ...account, ...direct });
  assert.throws(
    () => integrationCredentials({ ...configured, IRACING_CLIENT_ID: 'partial' }),
    /IRACING_CLIENT_SECRET must be set/,
  );
});

await test('rejects missing account credentials before starting tests', () => {
  for (const key of Object.keys(account)) {
    const env = { ...configured, [key]: '' };
    let started = false;
    assert.throws(
      () =>
        runIntegrationTests({
          env,
          spawn: () => {
            started = true;
          },
        }),
      new RegExp(`${key} must be set`),
    );
    assert.equal(started, false);
  }
});

await test('rejects malformed, disabled and incomplete client configuration without echoing secrets', () => {
  for (const value of [
    'secret-value-that-is-not-json',
    '{}',
    '[]',
    '[null]',
    '[{"enabled":false}]',
    '[{"enabled":"true"}]',
    '[{"clientId":"test","clientSecret":""}]',
  ]) {
    assert.throws(
      () => integrationCredentials({ ...account, IRACING_KEEPALIVE_CLIENTS: value }),
      (error) => {
        assert.match(error.message, /IRACING_KEEPALIVE_CLIENTS/);
        assert.ok(!error.message.includes('secret-value-that-is-not-json'));
        return true;
      },
    );
  }
});

await test('passes resolved credentials to Bun and preserves a failing test exit status', () => {
  let calls = 0;
  const status = runIntegrationTests({
    env: configured,
    spawn: (command, args, options) => {
      calls++;
      assert.equal(command, 'bun');
      assert.deepEqual(args, ['test', '.integration.test.ts']);
      assert.equal(options.stdio, 'inherit');
      assert.equal(options.env.IRACING_CLIENT_ID, client.clientId);
      assert.equal(options.env.IRACING_CLIENT_SECRET, client.clientSecret);
      assert.equal(options.env.IRACING_PASSWORD, account.IRACING_PASSWORD);
      assert.equal(options.env.IRACING_KEEPALIVE_CLIENTS, undefined);
      return { status: 17 };
    },
  });
  assert.equal(calls, 1);
  assert.equal(status, 17);
  assert.equal(runIntegrationTests({ env: configured, spawn: () => ({ status: null }) }), 1);
  assert.throws(
    () =>
      runIntegrationTests({ env: configured, spawn: () => ({ error: new Error('spawn failed') }) }),
    /Could not start Bun/,
  );
});

await test('masks each selected credential before starting the child in GitHub Actions', () => {
  const output = [];
  const direct = { IRACING_CLIENT_ID: 'client%id', IRACING_CLIENT_SECRET: 'secret\r\nvalue' };
  const status = runIntegrationTests({
    env: { ...account, ...direct, GITHUB_ACTIONS: 'true' },
    write: (line) => output.push(line),
    spawn: () => {
      assert.equal(output.length, 4);
      assert.ok(output.includes('::add-mask::client%25id\n'));
      assert.ok(output.includes('::add-mask::secret%0D%0Avalue\n'));
      return { status: 0 };
    },
  });
  assert.equal(status, 0);
});
