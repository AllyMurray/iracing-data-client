import { describe, expect, it } from 'bun:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { toPascal } from '../../scripts/generate-sdk/utils';
import { sampleEndpoint } from '../../scripts/sample-data';
import { IRacingClient } from '../client';
import * as sdk from '../index';

const directory = join(import.meta.dir, '../../samples');
const samples = readdirSync(directory).filter(
  (name) => name.endsWith('.json') && !name.startsWith('_'),
);
const exportsByName: Record<string, unknown> = sdk;

describe('Generated response schemas', () => {
  it.each(samples)('preserves every field in %s', async (file) => {
    const endpoint = sampleEndpoint(file);
    const schema = exportsByName[toPascal(endpoint)];
    if (
      !schema ||
      typeof schema !== 'object' ||
      !('parse' in schema) ||
      typeof schema.parse !== 'function'
    ) {
      throw new Error(`Missing response schema for ${endpoint}`);
    }
    const client = new IRacingClient({
      auth: {
        type: 'authorization-code',
        clientId: 'test',
        clientSecret: 'test',
        tokens: { accessToken: 'test' },
      },
      fetchFn: async () =>
        new Response(Bun.file(join(directory, file)), {
          headers: { 'Content-Type': 'application/json' },
        }),
    });

    // Use the client's case conversion, then check parsing independently.
    // Zod can accept the response while silently dropping newly added keys.
    const mapped = await client.get(
      `https://members-ng.iracing.com/data/${endpoint.replaceAll('.', '/')}`,
    );
    const parsed = schema.parse(mapped);
    expect(isDeepStrictEqual(parsed, mapped)).toBeTrue();
  });
});
