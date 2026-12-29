import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

// Member IDs occur under different names across member, league and results
// responses. Team, session, car and licence group IDs have their own meanings.
const memberIdField = /(?:cust(?:omer)?|member|driver|owner|user|winner(?:group)?)ids?$/;
const memberNameField =
  /^(?:displayname|username|iracingname|drivername|ownername|winnername|oncarname|firstname|lastname|nickname|drivernickname)$/;
const signedLink =
  /[?&](?:x-amz-[\w-]+|awsaccesskeyid|signature|security-token|access_token|token)=/i;
const placeholderUrl = 'https://example.invalid/';

// A host can mention people who aren't in the response, even when a session
// is refreshed on its own. The list of participants can't sanitise this text.
const memberText: Record<string, string> = {
  about: 'Sample description',
  message: 'Sample message',
  sessionname: 'Sample session',
  sessiondesc: 'Sample session description',
  airostername: 'Sample AI roster',
  leagueseasonname: 'Sample league season',
  racesetupfilename: 'sample-race.sto',
  qualsetupfilename: 'sample-qualifying.sto',
  lastlogin: '2000-01-01T00:00:00Z',
};

function fieldName(key: string): string {
  return key.replace(/[_-]/g, '').toLowerCase();
}

// Only member dictionaries use customer IDs. Car assets and attendance
// by car class also have numeric keys which must not be anonymised.
function isMemberMap(key: string): boolean {
  const field = fieldName(key);
  return (
    /(?:member|cust(?:omer)?|driver|user)s?(?:names?)?(?:map|byid|idtoname)?$/.test(field) ||
    /by(?:member|cust(?:omer)?|driver|user)id$/.test(field)
  );
}

function isMemberKey(field: string, key: string): boolean {
  return /^-?[1-9]\d*$/.test(key) && isMemberMap(field);
}

function customerId(record: Record<string, unknown>): unknown {
  return (
    record.cust_id ??
    record.custId ??
    record.custid ??
    record.customer_id ??
    record.customerId ??
    record.member_id ??
    record.driver_id ??
    record.user_id ??
    record.iracing_cust_id
  );
}

// Errors with locally constructed messages are safe for the scraper log.
export class SampleError extends Error {}

// The scraper writes numbered variants. Named variants keep captures that
// cannot reliably be requested, such as a team race or an empty standings page.
export function sampleEndpoint(filename: string): string {
  return filename.replace(/(?:_var(?:\d+|_[\w-]+))?\.json$/, '');
}

function sampleCsv(csv: string): string {
  // Never copy any part of a driver row, including quoted and multiline cells.
  const [header] = csv.trimStart().split(/[\r\n]/, 1);
  const columns = header.split(',');
  if (
    !columns.some((column) => ['DRIVER', 'CUSTID', 'STARTS', 'IRATING'].includes(column)) ||
    !columns.every((column) => /^[A-Z][A-Z0-9_]*$/.test(column))
  ) {
    throw new SampleError('Unexpected CSV header');
  }
  const example: Record<string, string> = {
    DRIVER: 'Driver 1',
    CUSTID: '-1',
    LOCATION: 'XX',
    CLUB_NAME: 'Sample Club',
    CLASS: 'A',
  };
  const row = columns.map((column) => example[column] ?? '0').join(',');
  return `${header}\n${row}\n`;
}

/** Make a fixture without mutating the live response used for follow-up requests. */
export function sanitiseSample(endpoint: string, response: unknown): unknown {
  // Per-response aliases retain joins (e.g. owner / roster) without persisting
  // a mapping or depending on the order in which endpoints were refreshed.
  const aliases = new Map<string, number>();
  const mapKeys = new Set<string>();
  // Some member dictionaries omit cust_id from the record itself.
  const keyedMembers = new WeakMap<object, string>();
  function alias(value: unknown): number {
    if (typeof value !== 'number' && typeof value !== 'string') return 1;
    const key = String(value);
    if (!aliases.has(key)) aliases.set(key, aliases.size + 1);
    return aliases.get(key)!;
  }

  function titleAlias(kind: 'league' | 'team', id: unknown, title: string): number {
    const key = typeof id === 'number' || typeof id === 'string' ? id : title;
    return alias(`${kind}:${key}`);
  }

  // The SDK's camel-case conversion removes leading hyphens from object
  // keys. Use high positive synthetic IDs for members who are also keys so
  // dictionary lookups survive both schema generation and SDK replay.
  function sampleId(value: string | number): number {
    const number = alias(value);
    return mapKeys.has(String(value)) ? Number.MAX_SAFE_INTEGER - number : -number;
  }

  // Assign aliases from structured IDs before processing embedded references.
  // A name, URL or description can precede the corresponding member record.
  const names = new Map<string, unknown>();
  function collect(value: unknown, key = ''): void {
    if (Array.isArray(value)) {
      for (const item of value) collect(item, key);
    } else if (value && typeof value === 'object') {
      const fields = value as Record<string, unknown>;
      // League sessions also nest the winning driver under winner.{id,name}.
      const winner = endpoint === 'league.season_sessions' && key === 'winner';
      const id = customerId(fields) ?? keyedMembers.get(fields) ?? (winner ? fields.id : undefined);
      if (winner && id) alias(id);
      const displayName =
        fields.display_name ??
        fields.displayName ??
        fields.username ??
        (id && !('award_id' in fields) ? fields.name : undefined);
      if (key !== 'farm' && typeof displayName === 'string' && displayName) {
        names.set(displayName, id);
      }
      if (endpoint === 'results.lap_data' && value === response && fields.group_id) {
        alias(fields.group_id);
      }
      const field = fieldName(key);
      for (const [child, item] of Object.entries(fields)) {
        if (isMemberKey(field, child)) {
          mapKeys.add(child);
          alias(child);
          if (item && typeof item === 'object') keyedMembers.set(item, child);
          if (typeof item === 'string' && item) names.set(item, child);
        }
        collect(item, child);
      }
    } else if (
      value &&
      memberIdField.test(fieldName(key)) &&
      (typeof value === 'number' || typeof value === 'string')
    ) {
      alias(value);
    }
  }
  collect(response);

  function visit(
    value: unknown,
    key: string,
    parent: string,
    record: Record<string, unknown>,
  ): unknown {
    if (key === '_rawData' && record._contentType === 'csv' && typeof value === 'string') {
      return sampleCsv(value);
    }
    if (value === null || value === '') return value;
    if (Array.isArray(value)) return value.map((item) => visit(item, key, parent, record));
    const field = fieldName(key);
    if (typeof value === 'object') {
      const fields = value as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(fields).map(([child, item]) => {
          const safeKey = isMemberKey(field, child) ? String(sampleId(child)) : child;
          return [safeKey, visit(item, child, field, fields)];
        }),
      );
    }

    // A team search echoes the same negative team ID in both parameters.
    if (
      endpoint.startsWith('results.search_') &&
      field === 'custid' &&
      typeof value === 'number' &&
      value < 0 &&
      value === record.team_id
    ) {
      return value;
    }

    const winner = endpoint === 'league.season_sessions' && parent === 'winner';
    const custId =
      customerId(record) ?? keyedMembers.get(record) ?? (winner ? record.id : undefined);
    const lap = endpoint === 'results.lap_data' && record === response;
    // A positive lap group identifies the driver even when cust_id is absent.
    // Negative group IDs can instead represent teams.
    const driverGroup = lap && field === 'groupid' && (Number(value) > 0 || value === custId);
    if (memberIdField.test(field) || driverGroup || (winner && field === 'id')) {
      if (typeof value === 'number') return value === 0 ? value : sampleId(value);
      if (typeof value === 'string') return value === '0' ? value : String(sampleId(value));
    }
    if (parent === 'account' && (field === 'irdollars' || field === 'ircredits')) {
      if (typeof value === 'number') return 0;
      if (typeof value === 'string') return '0';
    }
    if (typeof value !== 'string') return value;

    if (isMemberKey(parent, key)) return `Driver ${alias(key)}`;
    if (Object.hasOwn(memberText, field)) return memberText[field];
    if (endpoint.startsWith('league.')) {
      if (field === 'seasonname') return memberText.leagueseasonname;
      if (field === 'rules') return 'Sample league rules';
      // Season summaries omit the flag that distinguishes custom systems.
      const custom =
        parent === 'pointssystems' && (record.iracing_system ?? record.iracingSystem) !== true;
      if (field === 'pointssystemname' || (custom && field === 'name'))
        return 'Sample points system';
      if (field === 'pointssystemdesc' || (custom && field === 'description'))
        return 'Sample scoring rules';
    }
    // Official series also have heat names and descriptions supplied by iRacing.
    if (parent === 'heatsesinfo' && /^(?:hosted|league)\./.test(endpoint)) {
      if (field === 'heatinfoname') return 'Sample heat';
      if (field === 'description') return 'Sample heat description';
    }
    if (signedLink.test(value)) return field === 'chunkfilenames' ? 'chunk.json' : placeholderUrl;
    // This path can contain a driver ID even if neither ID is returned separately.
    if (endpoint === 'results.lap_data' && field === 'basedownloadurl') return placeholderUrl;

    // A result can identify a team by display_name and list its drivers separately.
    if (
      endpoint === 'results.get' &&
      field === 'displayname' &&
      typeof record.team_id === 'number' &&
      !custId
    ) {
      return `Sample Team ${alias('team:' + String(record.team_id))}`;
    }
    // Server farms have display names, and awards on member profiles have
    // both a name and a cust_id. Neither name identifies the member.
    const driverName = field === 'name' && (lap || custId || winner) && !('award_id' in record);
    if (parent !== 'farm' && (memberNameField.test(field) || driverName)) {
      let id = custId ?? (lap ? record.group_id : undefined);
      if (field === 'winnername')
        id = record.winner_id ?? record.winner_group_id ?? record.winnerId;
      if (field === 'ownername') id = record.owner_id ?? record.ownerId;
      if (
        field === 'drivernickname' &&
        record.driver &&
        typeof record.driver === 'object' &&
        'cust_id' in record.driver
      ) {
        id = record.driver.cust_id;
      }
      const number = alias(id);
      if (field === 'firstname') return 'Driver';
      if (field === 'lastname') return String(number);
      return `Driver ${number}`;
    }

    // League and team titles can name someone absent from the member list.
    if (field === 'leaguename') {
      return `Sample League ${titleAlias('league', record.league_id ?? record.leagueId, value)}`;
    }
    // team.membership omits the owner but includes auto-generated team names.
    if (field === 'teamname' && record.default_team && /^Team /i.test(value)) {
      return `Team Driver ${titleAlias('team', record.team_id ?? record.teamId, value)}`;
    }
    if (field === 'teamname' && /^(?:team|session|results|league)\./.test(endpoint)) {
      return `Sample Team ${titleAlias('team', record.team_id ?? record.teamId, value)}`;
    }
    if (/(?:url|link)$/.test(field) || /^https?:\/\//i.test(value)) {
      if (/[?&](?:host_)?cust(?:omer)?_?ids?=/i.test(value)) return placeholderUrl;
      if (value.match(/\d+/g)?.some((id) => aliases.has(id))) return placeholderUrl;
    }
    if (field === 'description' || field === 'teamname') {
      let text = value.replace(/\b\d+\b/g, (id) => (aliases.has(id) ? String(sampleId(id)) : id));
      for (const [name, id] of names) {
        if (text.toLowerCase().includes(name.toLowerCase())) {
          const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          text = text.replaceAll(new RegExp(escaped, 'gi'), `Driver ${alias(id)}`);
        }
      }
      return text;
    }
    return value;
  }

  return visit(response, '', '', {});
}

function hasEmptyList(value: unknown): boolean {
  if (Array.isArray(value)) return !value.length || value.some(hasEmptyList);
  return !!value && typeof value === 'object' && Object.values(value).some(hasEmptyList);
}

// Combine item shapes across all rows at the same path. The number and order
// of rows can change without losing a type, as can scalar values such as dates.
type Shape = {
  kinds: Set<string>;
  fields: Map<string, Shape>;
  items?: Shape;
};

function sampleShape(
  value: unknown,
  shape: Shape = { kinds: new Set(), fields: new Map() },
): Shape {
  if (Array.isArray(value)) {
    shape.kinds.add('array');
    for (const item of value) shape.items = sampleShape(item, shape.items);
  } else if (value && typeof value === 'object') {
    // Include each distinct set of keys so optional/removed fields are visible.
    shape.kinds.add(JSON.stringify(Object.keys(value).sort()));
    for (const [key, child] of Object.entries(value)) {
      shape.fields.set(key, sampleShape(child, shape.fields.get(key)));
    }
  } else {
    shape.kinds.add(value === null ? 'null' : typeof value);
  }
  return shape;
}

// Compare shapes only. Never merge fields from two real responses.
function preferPopulatedExample(endpoint: string, previous: unknown, incoming: unknown): boolean {
  const previousShape = sampleShape(previous);
  const incomingShape = sampleShape(incoming);
  if (endpoint.startsWith('stats.season_')) {
    // An empty standings or results page has no download URL. Treat that
    // paired change as part of the empty list, keeping all other checks.
    const before = previousShape.fields.get('chunk_info')?.fields;
    const after = incomingShape.fields.get('chunk_info')?.fields;
    const url = before?.get('base_download_url');
    if (
      before?.get('chunk_file_names')?.items &&
      !after?.get('chunk_file_names')?.items &&
      url?.kinds.has('string') &&
      after?.get('base_download_url')?.kinds.has('null')
    ) {
      after.set('base_download_url', url);
    }
  }

  let lostItems = false;
  function compatible(before: Shape, after: Shape): boolean {
    if (!isDeepStrictEqual(before.kinds, after.kinds)) return false;
    if (before.items && !after.items) lostItems = true;
    if (after.items && (!before.items || !compatible(before.items, after.items))) return false;
    for (const [key, field] of before.fields) {
      const next = after.fields.get(key);
      if (!next || !compatible(field, next)) return false;
    }
    return true;
  }
  return compatible(previousShape, incomingShape) && lostItems;
}

export function writeSample(
  file: string,
  endpoint: string,
  response: unknown,
): 'saved' | 'retained' {
  const sample = sanitiseSample(endpoint, response);
  if (existsSync(file) && hasEmptyList(sample)) {
    let previous: unknown;
    try {
      // Compare the same representation even if the file predates sanitisation.
      previous = sanitiseSample(endpoint, JSON.parse(readFileSync(file, 'utf8')));
    } catch (error) {
      // Allow a new response to repair a truncated fixture.
      if (!(error instanceof SyntaxError)) throw error;
    }
    if (preferPopulatedExample(endpoint, previous, sample)) {
      writeFileSync(file, JSON.stringify(previous, null, 2), 'utf8');
      return 'retained';
    }
  }
  writeFileSync(file, JSON.stringify(sample, null, 2), 'utf8');
  return 'saved';
}
