/** ---- Input types (from your index JSON) ---- */
export type ParamType = 'string' | 'number' | 'boolean' | 'numbers';
export type ParamDef = { type: ParamType; required?: boolean; note?: string };
export type Endpoint = { link: string; parameters?: Record<string, ParamDef> };
type Catalogue<T> = Record<string, Record<string, T | Record<string, T>>>;
export type Root = Catalogue<Endpoint>;

/** ---- Flattened endpoint type ---- */
export type Flat = {
  section: string;
  name: string; // "league.get"
  method: string; // "league_get"
  url: string;
  params: Record<string, ParamDef>;
  samplePath?: string;
  responseType?: string; // Generated response type name
};

// The catalogue can put endpoints one level below a service group. Keep
// names identical in the SDK, sample filenames and live catalogue checks.
export function* catalogueEntries<T extends { link: string }>(root: Catalogue<T>) {
  function isEndpoint(value: T | Record<string, T>): value is T {
    return typeof value?.link === 'string';
  }
  for (const [section, group] of Object.entries(root)) {
    for (const [key, value] of Object.entries(group)) {
      if (isEndpoint(value)) {
        yield { section, name: key, endpoint: value };
      } else if (value && typeof value === 'object') {
        for (const [child, endpoint] of Object.entries(value)) {
          if (isEndpoint(endpoint)) yield { section, name: `${key}.${child}`, endpoint };
        }
      }
    }
  }
}
