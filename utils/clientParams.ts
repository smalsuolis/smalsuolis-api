import { throwBadRequestError } from '../types/errors';

// The one `$raw` the web app sends: its free-text search box. The text itself
// travels in `bindings`, so it is never read as SQL. Must stay identical to the
// condition in smalsuolis-web, src/components/EventsContainer.tsx — otherwise
// the search there answers 400.
export const TEXT_SEARCH_CONDITION = '(events.name ilike ? OR events.body ilike ?)';

function isTextSearch(raw: any): boolean {
  return (
    raw?.condition === TEXT_SEARCH_CONDITION &&
    Array.isArray(raw.bindings) &&
    raw.bindings.length === 2 &&
    raw.bindings.every((binding: unknown) => typeof binding === 'string')
  );
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

// moleculer-postgis pastes geometries into SQL between single quotes, unescaped.
// GeoJSON has no use for the character, so a geometry carrying one is refused.
function assertPlainGeom(geom: unknown): void {
  const parsed = typeof geom === 'string' ? parseJson(geom) : undefined;
  if (parsed !== undefined) return assertPlainGeom(parsed);
  if (JSON.stringify(geom)?.includes("'")) throwBadRequestError('Invalid geometry.');
}

function assertNoRawSql(value: unknown): void {
  // Services parse JSON strings on the way to the database, more than once in
  // places, so a string is judged by what it parses to.
  if (typeof value === 'string') return assertNoRawSql(parseJson(value));
  if (!value || typeof value !== 'object') return;

  for (const [key, nested] of Object.entries(value)) {
    if (key === '$raw' && !isTextSearch(nested)) {
      throwBadRequestError('Raw query conditions are not allowed.');
    }
    if (key === 'geom') assertPlainGeom(nested);
    assertNoRawSql(nested);
  }
}

/**
 * Rejects request parameters that only server code may use. The database mixins
 * trust their caller with every one of them:
 * - `$raw` in `query` / `filter` and a `&` prefix in `sort` go into SQL as is;
 * - `scope` switches off default scopes, such as "only my subscriptions";
 * - `searchFields` adds an ungrouped OR, which steps around those same scopes.
 */
export function assertSafeClientParams(params: any): void {
  if (!params) return;

  for (const name of ['scope', 'searchFields']) {
    if (params[name] !== undefined) throwBadRequestError(`Parameter "${name}" is not allowed.`);
  }

  if (params.sort !== undefined && JSON.stringify(params.sort).includes('&')) {
    throwBadRequestError('Raw sorting is not allowed.');
  }

  assertPlainGeom(params.geom);
  assertNoRawSql(params.query);
  assertNoRawSql(params.filter);
}
