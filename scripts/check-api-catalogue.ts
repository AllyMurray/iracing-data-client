#!/usr/bin/env tsx
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DATA_API_BASE_URL } from '../src/auth/constants';
import { requestPasswordLimitedToken } from '../src/auth/flows/password-limited';
import { CatalogueError, compareCatalogues } from './api-catalogue';

const baseline = 'docs/api/index.json';

function readCatalogue(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new CatalogueError(
      `Could not read ${path === baseline ? baseline : 'the supplied file'} as JSON.`,
    );
  }
}

async function authenticate() {
  const {
    IRACING_CLIENT_ID: clientId,
    IRACING_CLIENT_SECRET: clientSecret,
    IRACING_USERNAME: username,
    IRACING_PASSWORD: password,
  } = process.env;
  if (!clientId || !clientSecret || !username || !password) {
    throw new CatalogueError('Set the iRacing OAuth credentials described in CONTRIBUTING.md.');
  }
  try {
    const tokens = await requestPasswordLimitedToken({
      clientId,
      clientSecret,
      username,
      password,
      fetchFn: (url, init) =>
        fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(30000) }),
    });
    return tokens.access_token;
  } catch {
    throw new CatalogueError('Could not authenticate with iRacing.');
  }
}

async function fetchCatalogue(token: string): Promise<unknown> {
  // Compare the raw snake_case names. The SDK normally camel-cases responses.
  const response = await fetch(`${DATA_API_BASE_URL}/data/doc`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new CatalogueError(`GET /data/doc returned HTTP ${response.status}.`);
  return response.json();
}

export async function checkCatalogue(source: { file?: string; accessToken?: string } = {}) {
  let message: string;
  let status: number;
  try {
    const local = readCatalogue(baseline);
    const candidate =
      source.file !== undefined
        ? readCatalogue(source.file)
        : await fetchCatalogue(source.accessToken ?? (await authenticate()));
    const { before, after, changes } = compareCatalogues(local, candidate);
    status = changes.length ? 1 : 0;
    message = changes.length
      ? [
          `API catalogue differs from ${baseline} (${before} -> ${after} endpoints).`,
          ...changes.map((change) => `- ${change}`),
          'Review the catalogue, refresh affected samples and run bun run sdk:generate.',
        ].join('\n')
      : `API catalogue matches ${baseline} (${after} endpoints).`;
  } catch (error) {
    // Fetch and JSON parser errors may quote response bodies or credentials.
    status = 2;
    message =
      error instanceof CatalogueError ? error.message : 'Could not fetch or parse /data/doc.';
  }
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## iRacing API catalogue\n\n${message}\n\n`);
  }
  return status;
}

async function main() {
  const { values } = parseArgs({ options: { file: { type: 'string' } } });
  process.exitCode = await checkCatalogue(values);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => {
    console.error('Usage: bun run sdk:check-catalogue [--file index.json]');
    process.exitCode = 2;
  });
}
