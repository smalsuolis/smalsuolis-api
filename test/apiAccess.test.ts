import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ServiceBroker } from 'moleculer';

// Read when the services load, hence the `require`s below. Nothing connects.
process.env.PORT = '0';
process.env.DB_CONNECTION ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
process.env.AUTH_API_KEY ||= 'unused';

const ApiService = require('../services/api.service').default;
const AuthService = require('../services/auth.service').default;

// Actions of a real service, with every handler replaced: the gateway sees the
// real `rest` / `auth` / `types`, and a call that gets through answers 'reached'.
function stubService(file: string) {
  const parser = new ServiceBroker({ logger: false });
  const { name, actions } = parser.createService(require(`../services/${file}`).default)
    .schema as any;
  const stubbed: any = {};
  for (const [key, action] of Object.entries<any>(actions || {})) {
    if (!action) continue;
    const { rest, auth, types } = action;
    stubbed[key] = { rest, auth, types, handler: () => 'reached' };
  }
  return { name, actions: stubbed };
}

const USERS: any = { user: { id: 1, type: 'USER' }, admin: { id: 2, type: 'ADMIN' } };

describe('API access', () => {
  const broker = new ServiceBroker({ logger: false });
  let base: string;

  before(async () => {
    const files = readdirSync(join(__dirname, '../services'))
      .map((file) => file.replace(/\.ts$/, ''))
      .filter((file) => file !== 'api.service');

    broker.createService(ApiService);
    for (const file of files) {
      const service = stubService(file);
      if (service.name === 'users') {
        service.actions.resolveByAuthUser = (ctx: any) => ctx.params.authUser;
        service.actions.count.handler = () => {
          throw Object.assign(new Error('select "email" from "users"'), { code: '22P02' });
        };
        service.actions.count.rest = 'GET /broken';
        service.actions.count.auth = 'PUBLIC';
      }
      if (service.name === 'auth') {
        service.actions['apps.resolveToken'] = () => ({ id: 1 });
        service.actions['users.resolveToken'] = (ctx: any) => USERS[ctx.meta.authToken];
        // The role check itself is the real one.
        service.actions.validateType.handler = AuthService.prototype.validateType;
      }
      broker.createService(service);
    }

    await broker.start();
    const api: any = broker.getLocalService('api');
    base = `http://127.0.0.1:${api.server.address().port}`;

    // Routes are generated from the services shortly after start.
    for (let i = 0; i < 100 && (await request('GET', '/events')) !== 200; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(await request('GET', '/events'), 200, 'routes were not generated');
  });

  after(() => broker.stop());

  async function request(method: string, path: string, token?: string) {
    const headers: any = token ? { authorization: `Bearer ${token}` } : {};
    const response = await fetch(base + path, { method, headers });
    await response.arrayBuffer();
    return response.status;
  }

  it('does not expose actions by name', async () => {
    for (const path of [
      '/events/removeAllEntities',
      '/events.removeAllEntities',
      '/users/find',
      '/users/findOrCreate',
      '/subscriptions/populateByProp',
      '/municipalities/import',
      '/auth/validateType',
    ]) {
      for (const token of [undefined, 'user', 'admin']) {
        assert.equal(await request('POST', path, token), 404, `${path} as ${token}`);
      }
    }
  });

  it('keeps admin routes for admins', async () => {
    for (const [method, path] of [
      ['GET', '/users'],
      ['GET', '/users/5'],
      ['PATCH', '/users/5'],
      ['DELETE', '/users/5'],
      ['POST', '/users/5/impersonate'],
      ['POST', '/integrations/lumbering/sync'],
    ]) {
      assert.equal(await request(method, path), 401, `${method} ${path} anonymous`);
      assert.equal(await request(method, path, 'user'), 401, `${method} ${path} as user`);
      assert.equal(await request(method, path, 'admin'), 200, `${method} ${path} as admin`);
    }
  });

  // A service on the database mixin gets public write routes unless it says
  // otherwise, so a new one has to be added here on purpose.
  it('has no routes that write, other than these', () => {
    const { aliases } = broker.getLocalService('api') as any;
    const writes = aliases
      .filter((alias: any) => alias.method !== 'GET')
      .map((alias: any) => `${alias.method} ${alias.path}`)
      .sort();

    assert.deepEqual(writes, [
      'DELETE subscriptions/:id',
      'DELETE users/:id',
      'PATCH subscriptions/:id',
      'PATCH users/:id',
      'PATCH users/me',
      'POST auth/change/accept',
      'POST auth/change/remind',
      'POST auth/change/verify',
      'POST auth/evartai/login',
      'POST auth/evartai/sign',
      'POST auth/login',
      'POST auth/logout',
      'POST auth/refresh',
      'POST integrations/fishStockings/sync',
      'POST integrations/infostatyba/sync',
      'POST integrations/landManagementPlanning/sync',
      'POST integrations/lumbering/sync',
      'POST integrations/savivaldybeZemetvarka/sync',
      'POST subscriptions',
      'POST subscriptions/removeMany',
      'POST subscriptions/setActive',
      'POST users',
      'POST users/:id/impersonate',
    ]);
  });

  it('does not show database errors to the client', async () => {
    const response = await fetch(`${base}/users/broken`);
    assert.equal(response.status, 500);
    assert.doesNotMatch(await response.text(), /select|email/);
  });

  it('checks client parameters on every route', async () => {
    const raw = encodeURIComponent(JSON.stringify({ $raw: 'true' }));
    assert.equal(await request('GET', `/events/count?query=${raw}`), 400);
    assert.equal(await request('GET', '/events?query[$raw]=true'), 400);
    assert.equal(await request('GET', '/subscriptions?scope=-user', 'user'), 400);
  });

  it('leaves the routes the web app uses open', async () => {
    for (const path of ['/events', '/events/5', '/events/count', '/integrations/last-update']) {
      assert.equal(await request('GET', path), 200, path);
    }
    assert.equal(await request('POST', '/users'), 200);
    assert.equal(await request('PATCH', '/users/me', 'user'), 200);
    assert.equal(await request('GET', '/subscriptions'), 401);
    assert.equal(await request('GET', '/subscriptions', 'user'), 200);
    assert.equal(await request('GET', '/subscriptions/5/events/count', 'user'), 200);
  });
});
