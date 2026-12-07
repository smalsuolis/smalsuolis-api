import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IntegrationsMixin } from '../mixins/integrations.mixin';

type Row = { id: number; externalId: string; deletedAt: Date | null; app: number };

// A stand-in for the events service: answers events.find the way the knex
// adapter does (query.app.$in, query.id.$gt, sort by id, limit), records every
// call, and fails on anything the cleanup should no longer use.
function fakeEvents(rows: Row[]) {
  const calls: string[] = [];
  const queries: any[] = [];
  const removed: number[] = [];
  const ctx = {
    async call(action: string, params: any) {
      calls.push(action);
      if (action === 'events.find') {
        // Keyset paging is only sound when sorted by id and blind to scopes.
        assert.equal(params.sort, 'id');
        assert.equal(params.scope, false);
        queries.push(params.query);
        const apps: number[] = params.query.app.$in;
        const after: number = params.query.id.$gt;
        return rows
          .filter((r) => apps.includes(r.app) && r.id > after)
          .sort((a, b) => a.id - b.id)
          .slice(0, params.limit)
          .map(({ id, externalId, deletedAt }) => ({ id, externalId, deletedAt }));
      }
      if (action === 'events.removeMany') {
        removed.push(...params.id);
        return params.id.length;
      }
      throw new Error(`unexpected call: ${action}`);
    },
  };
  return { ctx, calls, removed, queries };
}

async function runCleanup(rows: Row[], validIds: string[], appId = 6, prefix?: string) {
  const methods: any = (IntegrationsMixin() as any).methods;
  const self: any = {
    ...methods,
    validExternalIds: new Set(validIds),
    name: 'integrations.test',
    broker: { logger: { info: (): void => undefined } },
    stats: { total: 0, valid: { total: 0, inserted: 0, updated: 0 }, invalid: { total: 0 } },
  };
  const fake = fakeEvents(rows);
  await methods.cleanupInvalidEvents.call(self, fake.ctx, { id: appId }, prefix);
  return { calls: fake.calls, removed: fake.removed, queries: fake.queries, stats: self.stats };
}

describe('retiring events a run no longer saw', () => {
  it('walks every page by id instead of listing with offsets', async () => {
    // 12,001 rows = three pages of 5,000 — the last one partial.
    const rows: Row[] = Array.from({ length: 12001 }, (_, i) => ({
      id: i + 1,
      externalId: `p${i + 1}`,
      deletedAt: null,
      app: 6,
    }));
    const valid = rows.filter((r) => r.id % 1000 !== 0).map((r) => r.externalId);

    const { calls, removed, stats } = await runCleanup(rows, valid);

    assert.deepEqual(
      removed,
      [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000, 12000],
    );
    assert.equal(stats.invalid.removed, 12);
    assert.equal(calls.filter((c) => c === 'events.find').length, 3);
  });

  it('leaves already-deleted events and other apps alone', async () => {
    const rows: Row[] = [
      { id: 1, externalId: 'kept', deletedAt: null, app: 6 },
      { id: 2, externalId: 'gone', deletedAt: null, app: 6 },
      { id: 3, externalId: 'old', deletedAt: new Date(), app: 6 },
      { id: 4, externalId: 'other-app', deletedAt: null, app: 7 },
    ];

    const { removed } = await runCleanup(rows, ['kept']);

    assert.deepEqual(removed, [2]);
  });

  it('checks one more page when the last full page ends exactly at the end', async () => {
    const rows: Row[] = Array.from({ length: 5000 }, (_, i) => ({
      id: i + 1,
      externalId: `p${i + 1}`,
      deletedAt: null,
      app: 6,
    }));

    const { calls, removed } = await runCleanup(rows, ['p1']);

    assert.equal(removed.length, 4999);
    assert.equal(calls.filter((c) => c === 'events.find').length, 2);
  });

  it('keeps the source prefix on every page, next to the id bound', async () => {
    const rows: Row[] = Array.from({ length: 6000 }, (_, i) => ({
      id: i + 1,
      externalId: `portal:x:${i + 1}`,
      deletedAt: null,
      app: 8,
    }));

    const { queries } = await runCleanup(rows, [], 8, 'portal:x:');

    assert.equal(queries.length, 2);
    for (const q of queries) {
      assert.match(q.$raw, /^external_id LIKE 'portal:x:%'/);
      assert.ok(q.id.$gt >= 0);
    }
    assert.equal(queries[1].id.$gt, 5000);
  });

  it('stops after one empty page when the app has no events', async () => {
    const { calls, removed } = await runCleanup([], []);
    assert.deepEqual(calls, ['events.find']);
    assert.deepEqual(removed, []);
  });
});
