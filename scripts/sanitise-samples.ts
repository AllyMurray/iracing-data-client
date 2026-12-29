#!/usr/bin/env tsx
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { sampleEndpoint, sanitiseSample } from './sample-data';

const { values, positionals } = parseArgs({
  options: { check: { type: 'boolean' } },
  allowPositionals: true,
});
const directory = positionals[0] ?? 'samples';
const files = readdirSync(directory).filter(
  (file) => file.endsWith('.json') && file !== '_scrape_summary.json',
);
let changed = 0;

for (const file of files) {
  // An accidentally supplied project directory must not rewrite package.json,
  // tsconfig.json, etc. Samples are named section.endpoint with an optional variant.
  if (!/^[\w-]+(?:\.[\w-]+)+\.json$/.test(file)) {
    console.error(`Unexpected sample filename: ${file}`);
    process.exitCode = 1;
    continue;
  }
  const path = join(directory, file);
  const endpoint = sampleEndpoint(file);
  try {
    const original: unknown = JSON.parse(readFileSync(path, 'utf8'));
    const sample = sanitiseSample(endpoint, original);
    if (isDeepStrictEqual(original, sample)) continue;
    changed++;
    if (values.check) {
      console.error(`Unsanitised sample: ${file}`);
      process.exitCode = 1;
    } else {
      writeFileSync(path, JSON.stringify(sample, null, 2), 'utf8');
    }
  } catch {
    // JSON parser diagnostics can include excerpts from the original response.
    console.error(`Could not safely process ${file}`);
    process.exitCode = 1;
  }
}

console.log(
  `Checked ${files.length} samples, ${changed} ${values.check ? 'need sanitising' : 'updated'}.`,
);
