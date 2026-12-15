import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function required(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} must be set`);
  return value;
}

function firstEnabledClient(raw) {
  let clients;
  try {
    clients = JSON.parse(required(raw, 'IRACING_KEEPALIVE_CLIENTS'));
  } catch {
    // JSON parser errors can quote the input, which contains client secrets.
    throw new Error('IRACING_KEEPALIVE_CLIENTS must be a valid JSON array of OAuth clients');
  }
  if (!Array.isArray(clients)) throw new Error('IRACING_KEEPALIVE_CLIENTS must be a JSON array');
  for (const [index, client] of clients.entries()) {
    if (!client || typeof client !== 'object' || Array.isArray(client))
      throw new Error(`IRACING_KEEPALIVE_CLIENTS[${index}] must be an object`);
    if (client.enabled !== undefined && typeof client.enabled !== 'boolean')
      throw new Error(`IRACING_KEEPALIVE_CLIENTS[${index}].enabled must be a boolean`);
    if (client.enabled === false) continue;
    return {
      IRACING_CLIENT_ID: required(
        client.clientId,
        `IRACING_KEEPALIVE_CLIENTS[${index}].clientId`,
      ).trim(),
      IRACING_CLIENT_SECRET: required(
        client.clientSecret,
        `IRACING_KEEPALIVE_CLIENTS[${index}].clientSecret`,
      ).trim(),
    };
  }
  throw new Error('IRACING_KEEPALIVE_CLIENTS must contain at least one enabled OAuth client');
}

export function integrationCredentials(env) {
  const account = {
    IRACING_USERNAME: required(env.IRACING_USERNAME, 'IRACING_USERNAME'),
    IRACING_PASSWORD: required(env.IRACING_PASSWORD, 'IRACING_PASSWORD'),
  };
  // Preserve the individual credentials used by local dotenvx configuration.
  const client =
    env.IRACING_CLIENT_ID || env.IRACING_CLIENT_SECRET
      ? {
          IRACING_CLIENT_ID: required(env.IRACING_CLIENT_ID, 'IRACING_CLIENT_ID'),
          IRACING_CLIENT_SECRET: required(env.IRACING_CLIENT_SECRET, 'IRACING_CLIENT_SECRET'),
        }
      : firstEnabledClient(env.IRACING_KEEPALIVE_CLIENTS);
  return { ...account, ...client };
}

export function runIntegrationTests({
  env = process.env,
  spawn = spawnSync,
  write = (line) => process.stdout.write(line),
} = {}) {
  const credentials = integrationCredentials(env);
  if (env.GITHUB_ACTIONS === 'true') {
    // GitHub masks the JSON secret as a whole; also mask each selected field
    // before the child can log an OAuth or request failure.
    for (const value of Object.values(credentials)) {
      const escaped = value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
      write(`::add-mask::${escaped}\n`);
    }
  }
  const childEnv = { ...env, ...credentials };
  delete childEnv.IRACING_KEEPALIVE_CLIENTS;
  const result = spawn('bun', ['test', '.integration.test.ts'], {
    env: childEnv,
    stdio: 'inherit',
  });
  if (result.error) throw new Error('Could not start Bun integration tests');
  return result.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exitCode = runIntegrationTests();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
