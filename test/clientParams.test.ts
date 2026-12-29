import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertSafeClientParams, TEXT_SEARCH_CONDITION } from '../utils/clientParams';

const rejects = (params: any) =>
  assert.throws(() => assertSafeClientParams(params), { code: 400 }, JSON.stringify(params));
const accepts = (params: any) => assert.doesNotThrow(() => assertSafeClientParams(params));

const INJECTION = { $raw: '(select count(*) from users) > 0' };
const textSearch = (bindings: unknown, condition = TEXT_SEARCH_CONDITION) => ({
  $raw: { condition, bindings },
});

describe('assertSafeClientParams', () => {
  it('rejects raw SQL wherever a query can carry it', () => {
    rejects({ query: INJECTION });
    rejects({ query: JSON.stringify(INJECTION) });
    rejects({ query: JSON.stringify(JSON.stringify(INJECTION)) });
    rejects({ query: [JSON.stringify(INJECTION)] });
    rejects({ query: { $or: [{ app: 1 }, { $and: [INJECTION] }] } });
    rejects({ query: { name: INJECTION } });
    rejects({ filter: { app: INJECTION } });
    rejects({ filter: JSON.stringify({ $or: { app: INJECTION } }) });
  });

  it('lets through only the text search the web app sends', () => {
    accepts({ query: textSearch(['%Bareikiškės%', '%Bareikiškės%']) });
    accepts({ query: JSON.stringify({ app: { $in: [1] }, ...textSearch(["%' OR 1=1%", '%a%']) }) });

    rejects({ query: textSearch(['%a%', '%a%'], `${TEXT_SEARCH_CONDITION} OR true`) });
    rejects({ query: textSearch(['%a%']) });
    rejects({ query: textSearch('%a%') });
    rejects({ query: textSearch(['%a%', { toSQL: 'x' }]) });
  });

  it('rejects raw sorting', () => {
    rejects({ sort: '&(select 1)' });
    rejects({ sort: '-startAt,&(select 1)' });
    rejects({ sort: ['id', '&(select 1)'] });
  });

  it('rejects a geometry that could close the SQL string it is pasted into', () => {
    const point = { type: 'Point', coordinates: [500000, 6000000] };
    const attack = { ...point, x: "'||(select 1)||'" };
    const collection = (geometry: any) => ({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry, properties: { bufferSize: 1000 } }],
    });

    rejects({ query: { geom: attack } });
    rejects({ query: { geom: JSON.stringify(attack) } });
    rejects({ query: { geom: JSON.stringify(attack).replace(/'/g, '\\u0027') } });
    rejects({ query: JSON.stringify({ geom: collection(attack) }) });
    rejects({ geom: collection(attack) });
    rejects({ geom: { ...point, "'": 1 } });

    accepts({ query: JSON.stringify({ geom: collection(point) }) });
    accepts({ geom: collection(point), name: "O'Brien" });
  });

  it('rejects searchFields but not search', () => {
    rejects({ search: 'e', searchFields: 'name,name' });
    accepts({ search: 'Bareikiškės' });
  });

  it('rejects any scope', () => {
    for (const scope of ['-user', ['-user'], 'false', false, '']) rejects({ scope });
  });

  it('accepts ordinary requests', () => {
    accepts(undefined);
    accepts({});
    accepts({ query: '', sort: ['-startAt', 'id'], page: '1', populate: ['geom', 'app'] });
    accepts({ query: { startAt: { $gte: '2026-01-01 00:00' }, categoryGroup: [1, 2] } });
    accepts({ query: 'not json', filter: { name: 'raw' } });
  });
});
