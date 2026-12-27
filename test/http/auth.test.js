import { blacklistKeys } from '../../src/lib/auth/blacklist.js';
import { authenticate } from '../../src/lib/auth/index.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../../src/app.js';
import { issue } from '../../src/lib/auth/tokens.js';
import { config, requests } from '../helpers/auth.js';
import { capture } from '../helpers/logging.js';
import vector from '../fixtures/password.json' with { type: 'json' };

test('校验与身份错误、Redis 不可用均在业务查询前返回', async t => {
  const settings = config();
  const pair = await issue(settings.auth, { id: 2, user_type: 10 });
  const redis = {
    blacklistKeys: blacklistKeys(),
    mGet: async () => {
      throw new Error();
    }
  };
  const app = buildApp({ config: settings, redis });
  t.after(() => app.close());
  const api = requests(app);
  const access_token = pair.access.token;
  for (const response of [
    await api.current(),
    await api.current({ access_token: 'bad' }),
    await api.current({ access_token: pair.refresh.token }),
    await api.refresh({ id: pair.sid, refresh_token: access_token })
  ]) {
    assert.equal(response.statusCode, 401);
    assert.equal(response.json().errcode, 100403);
  }
  assert.equal((await api.current({ access_token })).json().errcode, 400013);
  assert.equal((await api.login('u', 3)).json().errcode, 400002);
  assert.equal((await api.logout({ id: 'bad', access_token })).json().errcode, 400004);
});

test('控制器成功响应及日志排除凭证', async t => {
  const logs = capture();
  const user = { id: 1, user_type: 10, password_hash: vector.phc, is_enabled: 1 };
  const rows = [];
  const db = {
    connect: async () => db,
    release() {},
    async query(sql) {
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { command: sql };
      return { rows: [rows.shift()] };
    }
  };
  const redis = {
    blacklistKeys: blacklistKeys(),
    isReady: true,
    mGet: async () => ['1', null],
    multi: () => ({
      set() {
        return this;
      },
      pExpireAt() {},
      async exec() {
        return ['OK', 1];
      }
    })
  };
  const app = buildApp({ config: config(), db, redis, logger: logs.logger });
  t.after(() => app.close());
  const api = requests(app);
  rows.push(user, user, null, { created_at: new Date(), updated_at: new Date() }, null);
  const first = (await api.login('test', vector.password)).json();
  assert.equal(first.expires_in, 7200);
  const session = {
    user_id: 1,
    uuid: first.id,
    access_jti: 'old',
    access_exp: new Date(Date.now() + 60000)
  };
  rows.push(user, session, null, null, null);
  const second = (await api.refresh(first)).json();
  assert.equal(second.id, first.id);
  rows.push({ id: 1 });
  assert.deepEqual((await api.current(second)).json(), { id: 1 });
  assert.equal((await api.change(second, vector.password, 'a', 'b')).json().errcode, 100301);
  rows.push(user);
  assert.equal((await api.change(second, 'bad', 'new')).json().errcode, 100407);
  rows.push(user, session, null, null, null);
  assert.equal((await api.logout(second)).statusCode, 204);
  const output = JSON.stringify(logs.read());
  for (const secret of [
    vector.password,
    vector.phc,
    first.access_token,
    first.refresh_token,
    second.access_token,
    second.refresh_token
  ])
    assert.ok(!output.includes(secret));
});

test('普通员工无法访问管理员接口', async t => {
  const settings = config();
  const app = buildApp({
    config: settings,
    redis: { blacklistKeys: blacklistKeys(), mGet: async () => ['1', null] }
  });
  t.after(() => app.close());
  app.get('/admin', async request => authenticate(request, 'ROLE_ADMIN'));
  for (const user_type of [0, 10]) {
    const { access } = await issue(settings.auth, { id: 8, user_type });
    const response = await app.inject({
      url: '/admin',
      headers: { authorization: 'Bearer ' + access.token }
    });
    if (user_type === 0) {
      assert.equal(response.statusCode, 403);
      assert.equal(response.json().errcode, 100404);
    } else assert.deepEqual(response.json(), { id: 8, scopes: ['ROLE_MEMBER', 'ROLE_ADMIN'] });
  }
});

test('登录散列满载快速拒绝，窗口内按账号限流，到期恢复', async t => {
  const settings = config();
  Object.assign(settings.auth, { hashConcurrency: 1, loginAttempts: 1, loginWindow: 1000 });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const db = { query: async () => ({ rows: [] }) };
  const app = buildApp({ config: settings, db });
  t.after(() => app.close());
  const api = requests(app);
  const batch = await Promise.all(['a', 'b', 'c'].map(name => api.login(name, 'bad')));
  assert.deepEqual(batch.map(r => r.statusCode).sort(), [400, 503, 503]);
  const denied = await api.login('a', 'bad');
  assert.equal(denied.statusCode, 503);
  assert.equal(denied.json().errcode, 400013);
  now = 1000;
  assert.equal((await api.login('a', 'bad')).json().errcode, 100400);
});
