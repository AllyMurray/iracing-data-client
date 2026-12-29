import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { catalogueEntries } from './generate-sdk/types';

// Accept new parameter types and metadata so the report can identify changes
// even when the generator doesn't understand them yet.
const identifier = z.string().regex(/^[\w-]+$/);
const parameter = z.looseObject({
  type: identifier,
  required: z.boolean().default(false),
});
const endpoint = z.looseObject({
  link: z.httpUrl(),
  expirationSeconds: z.int().nonnegative().optional(),
  parameters: z.record(identifier, parameter).default({}),
});
const group = z.record(identifier, endpoint);
const section = z.record(identifier, z.union([endpoint, group]));
const catalogue = z.record(identifier, section);

export class CatalogueError extends Error {}

function index(input: unknown, source: string) {
  const result = catalogue.safeParse(input);
  const invalid = new CatalogueError(`Invalid or empty API catalogue in ${source}.`);
  if (!result.success) throw invalid;
  const entries = new Map<string, z.infer<typeof endpoint>>();
  for (const entry of catalogueEntries(result.data)) {
    entries.set(`${entry.section}.${entry.name}`, entry.endpoint);
  }
  // A section may lose its last endpoint. An entirely empty response is
  // more likely an upstream failure than the removal of every endpoint.
  if (!entries.size) throw invalid;
  return entries;
}

function keys(before: object, after: object) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
}

function display(value: unknown) {
  return value === undefined ? 'absent' : JSON.stringify(value);
}

export function compareCatalogues(baseline: unknown, candidate: unknown) {
  const before = index(baseline, 'docs/api/index.json');
  const after = index(candidate, 'the comparison source');
  const changes: string[] = [];

  // Show only structural values. URLs, notes and arbitrary upstream metadata
  // must not be copied into CI logs or workflow summaries.
  function compareFields(
    path: string,
    left: Record<string, unknown>,
    right: Record<string, unknown>,
    visible: string[],
  ) {
    for (const key of keys(left, right)) {
      if (isDeepStrictEqual(left[key], right[key])) continue;
      const field = identifier.safeParse(key).success ? key : 'metadata';
      const detail = visible.includes(key)
        ? ` (${display(left[key])} -> ${display(right[key])})`
        : '';
      changes.push(`Changed ${path}.${field}${detail}`);
    }
  }

  for (const name of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const previous = before.get(name);
    const current = after.get(name);
    if (!previous || !current) {
      changes.push(`${current ? 'Added' : 'Removed'} endpoint ${name}`);
      continue;
    }
    const { parameters: oldParams, ...oldEndpoint } = previous;
    const { parameters: newParams, ...newEndpoint } = current;
    compareFields(name, oldEndpoint, newEndpoint, ['expirationSeconds']);
    for (const key of keys(oldParams, newParams)) {
      const path = `${name}.parameters.${key}`;
      if (!Object.hasOwn(oldParams, key) || !Object.hasOwn(newParams, key)) {
        changes.push(`${Object.hasOwn(newParams, key) ? 'Added' : 'Removed'} parameter ${path}`);
      } else {
        compareFields(path, oldParams[key], newParams[key], ['type', 'required']);
      }
    }
  }
  return { before: before.size, after: after.size, changes };
}
