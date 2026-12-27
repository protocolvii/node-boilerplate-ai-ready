import { loadConfig } from '../../src/config.js';
import { authenticate } from '../../src/lib/auth/index.js';
import { issue } from '../../src/lib/auth/tokens.js';
import { contractClient } from '../helpers/contract.js';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import test, { beforeEach, after } from 'node:test';
import { execFileSync, spawnSync, fork } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { temporary } from '../helpers/logging.js';
import { env } from '../helpers/app.js';

import { decodeJwt } from 'jose';
import { buildApp } from '../../src/app.js';
import { checkBlacklist, createRedis, restore } from '../../src/lib/auth/blacklist.js';
import { initializeAdmin } from '../../src/api/user/accounts.js';
import { authDatabase, resetDatabase, testRedisPort } from '../helpers/database.js';
import { config, requests } from '../helpers/auth.js';
import { capture } from '../helpers/logging.js';
import vector from '../fixtures/password.json' with { type: 'json' };
import { createCompiler } from '../../src/lib/validation/compiler.js';
import { tokenResponse } from '../../src/api/authorizations/schemas.js';
import { userResponse } from '../../src/api/user/schemas.js';

const db = await authDatabase(after);
const compose = (...args) =>
  execFileSync(
    'docker',
    [
      'compose',
      '-p',
      process.env.TEST_COMPOSE_PROJECT ?? 'node-ai-backend-test',
      '--env-file',
      '/dev/null',
      '-f',
      'compose.test.yaml',
      ...args
    ],
    { encoding: 'utf8' }
  ).trim();
const redisPassword = 'ab'.repeat(32);
const port = testRedisPort();
assert.equal(compose('port', 'redis', '6379'), '127.0.0.1:' + port);
let redis = createRedis({ password: redisPassword, host: '127.0.0.1', port });
after(() => {
  if (redis.isOpen) redis.destroy();
});
await redis.connect();
const logs = capture();
const app = buildApp({ config: config(), db, redis, logger: logs.logger });
after(() => app.close());
const api = requests(await contractClient(app));
const password = vector.password;
const validate = createCompiler();
const tokens = validate({ schema: tokenResponse });
const profile = validate({ schema: userResponse });
beforeEach(async () => {
  await resetDatabase(db);
  await restore(db, redis, { force: true });
  await initializeAdmin(db, 'admin', password);
});
async function login(name = 'admin', pass = password) {
  const result = await api.login(name, pass);
  assert.equal(result.statusCode, 200);
  const pair = result.json();
  assert.equal(tokens(pair), true);
  assert.equal(pair.created_at, pair.updated_at);
  assert.equal(pair.expires_in, 7200);
  for (const [token, ttl] of [
    [pair.access_token, 7200],
    [pair.refresh_token, 604800]
  ]) {
    const { exp, iat } = decodeJwt(token);
    assert.equal(exp - iat, ttl);
  }
  return pair;
}
function unauthorized(response) {
  assert.equal(response.statusCode, 401);
  assert.equal(response.json().errcode, 100403);
}
function empty(response) {
  assert.equal(response.statusCode, 204);
  assert.equal(response.body, '');
}
async function assertExpiry(key, exp) {
  const start = Date.now();
  const ttl = await redis.pTTL(key);
  assert.ok(ttl > 0 && ttl >= exp * 1000 - Date.now() - 1000 && ttl <= exp * 1000 - start + 1000);
}
async function revoked(pair) {
  unauthorized(await api.current(pair));
  unauthorized(await api.refresh(pair));
}
test('成功登录提交后重置同一窗口内的尝试次数', async t => {
  const settings = config();
  settings.auth.loginAttempts = 2;
  const instance = buildApp({ config: settings, db, redis });
  t.after(() => instance.close());
  const client = requests(instance);
  assert.equal((await client.login('admin', 'bad')).statusCode, 400);
  for (let i = 0; i < 2; i++) assert.equal((await client.login('admin', password)).statusCode, 200);
});

test('管理员只初始化一次，登录审计、禁用和软删唯一性', async () => {
  await assert.rejects(initializeAdmin(db, 'second', password), /已有管理员/);
  for (const [name, pass] of [
    ['missing', password],
    ['admin', 'bad']
  ])
    assert.equal((await api.login(name, pass)).json().errcode, 100400);
  assert.equal((await db.query('SELECT FROM app.authorizations')).rowCount, 0);
  const pair = await login();
  assert.deepEqual(decodeJwt(pair.access_token).scopes, ['ROLE_MEMBER', 'ROLE_ADMIN']);
  const user = (await api.current(pair)).json();
  assert.equal(profile(user), true);
  assert.equal(user.username, 'admin');
  assert.equal(user.last_login_ip, '127.0.0.1');
  assert.equal(user.user_type, 10);
  await db.query('UPDATE app.users SET is_enabled=0');
  assert.equal((await api.login('admin', password)).json().errcode, 100401);
  unauthorized(await api.refresh(pair));
  unauthorized(await api.current(pair));
  await db.query('UPDATE app.users SET is_del=1');
  await initializeAdmin(db, 'admin', password);
  assert.equal(
    (await db.query("SELECT FROM app.authorizations_logs WHERE event='denied'")).rowCount,
    3
  );
});

test('并发刷新唯一成功，旧双令牌拒绝，Redis 重启恢复原到期时间', async () => {
  const first = await login();
  const all = await Promise.all(Array.from({ length: 8 }, () => api.refresh(first)));
  const success = all.filter(r => r.statusCode === 200);
  assert.equal(success.length, 1, JSON.stringify(all.map(r => r.statusCode)));
  for (const response of all) if (response !== success[0]) unauthorized(response);
  const next = success[0].json();
  assert.equal(tokens(next), true);
  assert.equal(next.id, first.id);
  assert.equal(next.created_at, first.created_at);
  assert.ok(next.updated_at > next.created_at);
  assert.notEqual(next.access_token, first.access_token);
  assert.notEqual(next.refresh_token, first.refresh_token);
  await revoked(first);
  const { jti, exp } = decodeJwt(first.access_token);
  const key = 'auth:revoked:' + jti;
  await assertExpiry(key, exp);
  const audit = await db.query('SELECT access_jti FROM app.authorizations_blacklist');
  assert.deepEqual(audit.rows, [{ access_jti: jti }]);
  redis.destroy();
  compose('restart', 'redis');
  redis = createRedis({ password: redisPassword, host: '127.0.0.1', port: testRedisPort() });
  app.redis = redis;
  await redis.connect();
  assert.equal(await redis.get(key), null);
  unauthorized(await api.current(first));
  await assertExpiry(key, exp);
  assert.equal((await api.current(next)).statusCode, 200);
  assert.equal((await api.refresh(next)).statusCode, 200);
});

test('跨会话拒绝、单设备注销、改密撤销同账号全部会话并保护其他账号', async () => {
  await db.query("INSERT INTO app.users(username,password_hash) VALUES('other',$1)", [vector.phc]);
  const other = await login('other');
  const first = await login();
  const second = await login();
  unauthorized(await api.logout({ ...first, id: second.id }));
  unauthorized(await api.refresh({ ...second, id: other.id }));
  empty(await api.logout(first));
  await revoked(first);
  assert.equal((await api.current(second)).statusCode, 200);
  const third = await login();
  const changed = '  新的密码!  ';
  assert.equal((await api.change(second, 'incorrect', changed)).json().errcode, 100407);
  empty(await api.change(second, password, changed));
  await revoked(second);
  await revoked(third);
  assert.equal((await api.current(other)).statusCode, 200);
  assert.equal((await api.refresh(other)).statusCode, 200);
  assert.equal((await api.login('admin', password)).json().errcode, 100400);
  await login('admin', changed);
  const hash = (await db.query("SELECT password_hash FROM app.users WHERE username='admin'"))
    .rows[0].password_hash;
  const output = JSON.stringify(logs.read());
  for (const value of [
    hash,
    password,
    changed,
    first.access_token,
    second.refresh_token,
    '$argon2id$'
  ])
    assert.ok(!output.includes(value));
});

test('撤销审计失败不写缓存，Redis 写入中断回滚数据库，断开时拒绝请求', async t => {
  const pair = await login();
  await db.query(
    'ALTER TABLE app.authorizations_blacklist ADD CONSTRAINT ck_test_fail CHECK(false)'
  );
  try {
    assert.equal((await api.refresh(pair)).statusCode, 500);
  } finally {
    await db.query('ALTER TABLE app.authorizations_blacklist DROP CONSTRAINT ck_test_fail');
  }
  assert.equal((await api.current(pair)).statusCode, 200);
  const multi = redis.multi.bind(redis);
  t.mock.method(
    redis,
    'multi',
    () => {
      const batch = multi();
      redis.destroy();
      return batch;
    },
    { times: 1 }
  );
  try {
    assert.equal((await api.refresh(pair)).statusCode, 503);
    assert.equal((await api.current(pair)).json().errcode, 400013);
    assert.equal((await db.query('SELECT FROM app.authorizations_blacklist')).rowCount, 0);
  } finally {
    if (!redis.isOpen) await redis.connect();
  }
  assert.equal((await api.refresh(pair)).statusCode, 200);
});

test('初始化脚本从标准输入建号，真实入口连接依赖、登录并正常退出', { timeout: 20000 }, async t => {
  await resetDatabase(db);
  const dir = await temporary(t);
  const settings = {
    ...env,
    LOG__DIR: dir,
    DB__HOST: db.options.host,
    DB__PORT: String(db.options.port),
    DB__NAME: db.options.database,
    DB__USER: db.options.user,
    DB__PASSWORD_FILE: dir + '/db',
    AUTH__JWT_KEY_FILE: dir + '/jwt',
    AUTH__SUB_KEY_FILE: dir + '/sub',
    REDIS__PASSWORD_FILE: dir + '/redis',
    REDIS__HOST: '127.0.0.1',
    REDIS__PORT: compose('port', 'redis', '6379').split(':')[1],
    AUTH__ACCESS_TTL: '55',
    AUTH__REFRESH_TTL: '86'
  };
  writeFileSync(settings.REDIS__PASSWORD_FILE, redisPassword);
  writeFileSync(settings.DB__PASSWORD_FILE, db.options.password);
  for (const key of [settings.AUTH__JWT_KEY_FILE, settings.AUTH__SUB_KEY_FILE])
    writeFileSync(key, randomBytes(32).toString('hex'));
  const denied = spawnSync(process.execPath, ['scripts/admin.js', 'first'], {
    env: { ...settings, AUTH__MODE: 'verify' },
    input: password + '\n',
    encoding: 'utf8',
    timeout: 5000
  });
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /仅允许 AUTH__MODE=full/);
  await redis.del('auth:ready');
  const verifier = fork('src/server.js', { env: { ...settings, AUTH__MODE: 'verify' } });
  t.after(() => {
    if (verifier.exitCode === null && !verifier.signalCode) verifier.kill('SIGKILL');
  });
  const stopped = once(verifier, 'exit');
  const [started] = await Promise.race([once(verifier, 'message'), stopped]);
  assert.ok(started?.port);
  assert.equal((await fetch('http://127.0.0.1:' + started.port + '/health/ready')).status, 503);
  assert.equal(await redis.get('auth:ready'), null);
  verifier.kill('SIGTERM');
  assert.deepEqual(await stopped, [0, null]);
  const init = spawnSync(process.execPath, ['scripts/admin.js', 'first'], {
    env: settings,
    input: password + '\n',
    encoding: 'utf8',
    timeout: 5000
  });
  assert.equal(init.status, 0, init.stderr);
  assert.ok(!init.stdout.includes(password));
  const child = fork('src/server.js', { env: settings });
  t.after(() => {
    if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
  });
  const exit = once(child, 'exit');
  const [ready] = await Promise.race([once(child, 'message'), exit]);
  assert.ok(ready?.port);
  const response = await fetch('http://127.0.0.1:' + ready.port + '/authorizations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'first', password })
  });
  assert.equal(response.status, 200);
  const pair = await response.json();
  assert.equal(pair.expires_in, 55);
  const { iat, exp } = decodeJwt(pair.refresh_token);
  assert.equal(exp - iat, 86);
  child.kill('SIGTERM');
  assert.deepEqual(await exit, [0, null]);
});

test('A5 确认密码不一致时保留密码、会话和撤销状态', async () => {
  const pair = await login();
  const state = async () =>
    (
      await db.query(`SELECT u.password_hash, a.uuid, a.is_del, a.access_jti, a.refresh_jti
      FROM app.users u JOIN app.authorizations a ON a.user_id=u.id`)
    ).rows;
  const before = await state();
  assert.equal(before.length, 1);
  const result = await api.change(pair, password, 'new', 'different');
  assert.equal(result.statusCode, 400);
  assert.equal(result.json().errcode, 100301);
  assert.ok(isDeepStrictEqual(await state(), before));
  assert.equal((await db.query('SELECT FROM app.authorizations_blacklist')).rowCount, 0);
  assert.equal((await api.current(pair)).statusCode, 200);
});

test('verify 实例只读共享撤销状态，缺标记和断线均拒绝认证', async t => {
  const pair = await login();
  const before = async () => (await db.query('SELECT * FROM app.authorizations_blacklist')).rows;
  assert.deepEqual(await before(), []);
  const verifier = buildApp({
    config: { ...config(), auth: { ...app.auth, mode: 'verify' } },
    redis
  });
  t.after(() => verifier.close());
  verifier.get(
    '/business',
    { config: { operationId: 'business', scope: 'ROLE_ADMIN' } },
    async request => authenticate(request, 'ROLE_ADMIN')
  );
  const call = token =>
    verifier.inject({ url: '/business', headers: { authorization: 'Bearer ' + token } });
  const ok = await call(pair.access_token);
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.json(), { id: 1, scopes: ['ROLE_MEMBER', 'ROLE_ADMIN'] });
  const member = await issue(app.auth, { id: 2 });
  assert.equal((await call(member.access.token)).statusCode, 403);
  const expired = await issue({ ...app.auth, access: -1 }, { id: 1, user_type: 10 });
  assert.equal((await call(expired.access.token)).statusCode, 401);
  const api = requests(verifier);
  for (const response of [
    await api.login('a', 'b'),
    await api.logout(pair),
    await api.refresh(pair),
    await api.current(pair),
    await api.change(pair, 'a', 'b')
  ])
    assert.equal(response.statusCode, 404);
  const key = 'auth:revoked:' + decodeJwt(pair.access_token).jti;
  await redis.set(key, '1', { EX: 60 });
  assert.equal((await call(pair.access_token)).statusCode, 401);
  await redis.del(key);
  assert.equal((await verifier.inject('/health/ready')).statusCode, 200);
  await redis.del('auth:ready');
  assert.equal((await call(pair.access_token)).statusCode, 503);
  assert.equal((await verifier.inject('/health/ready')).statusCode, 503);
  assert.equal(await redis.get('auth:ready'), null);
  redis.destroy();
  try {
    assert.equal((await call(pair.access_token)).statusCode, 503);
  } finally {
    await redis.connect();
  }
  assert.deepEqual(await before(), []);
});

test('同库前缀隔离，注销即时生效，verify 只读，full 仅恢复自己的键', async t => {
  async function instance(mode, keyPrefix) {
    const settings = {
      host: '127.0.0.1',
      port: testRedisPort(),
      password: redisPassword,
      database: 3,
      keyPrefix
    };
    const cache = createRedis(settings);
    t.after(() => {
      if (cache.isOpen) cache.destroy();
    });
    await cache.connect();
    const server = buildApp({
      config: { ...config(), auth: { ...app.auth, mode, redis: settings } },
      db,
      redis: cache
    });
    t.after(() => server.close());
    server.get('/business', { config: { operationId: 'business', scope: 'ROLE_ADMIN' } }, request =>
      authenticate(request, 'ROLE_ADMIN')
    );
    return server;
  }
  const full = await instance('full', 'org:a');
  const same = await instance('verify', 'org:a');
  const other = await instance('verify', 'org:b');
  const cache = full.redis;
  const keys = async () => (await cache.keys('*')).sort();
  assert.equal((await full.inject('/health/ready')).statusCode, 200);
  const service = requests(full);
  const pair = (await service.login('admin', password)).json();
  const { jti } = decodeJwt(pair.access_token);
  const call = async server =>
    (
      await server.inject({
        url: '/business',
        headers: { authorization: 'Bearer ' + pair.access_token }
      })
    ).statusCode;
  assert.equal(await call(same), 200);
  empty(await service.logout(pair));
  assert.equal(await call(same), 401);
  const expected = ['org:a:auth:ready', 'org:a:auth:revoked:' + jti];
  assert.deepEqual(await keys(), expected);
  assert.equal(await call(other), 503);
  assert.equal((await other.inject('/health/ready')).statusCode, 503);
  assert.deepEqual(await keys(), expected);
  await cache.set('org:b:auth:ready', '1');
  assert.equal(await call(other), 200);
  await cache.del([...expected, 'org:b:auth:ready']);
  await restore(db, cache);
  assert.deepEqual(await keys(), expected);
  assert.equal(await call(same), 401);
  assert.equal(await call(other), 503);
  assert.equal(await redis.get('org:a:auth:ready'), null);
});

test('刷新已过期的访问令牌只追加审计，撤销和恢复均不覆盖原键', async t => {
  const pair = await login();
  const { jti } = decodeJwt(pair.access_token);
  const key = 'auth:revoked:' + jti;
  await db.query("UPDATE app.authorizations SET access_exp=clock_timestamp()-interval '1 second'");
  await redis.set(key, 'sentinel');
  t.after(() => redis.del(key));
  assert.equal((await api.refresh(pair)).statusCode, 200);
  assert.equal(
    (await db.query('SELECT FROM app.authorizations_blacklist WHERE access_jti=$1', [jti]))
      .rowCount,
    1
  );
  assert.equal(await redis.get(key), 'sentinel');
  await restore(db, redis);
  assert.equal(await redis.get(key), 'sentinel');
});

test('六个并发请求共享恢复，第二批失败不放行，重试补齐全部键', async t => {
  const pair = await login();
  const { rows } =
    await db.query(`INSERT INTO app.authorizations_blacklist(user_id,auth_uuid,access_jti,access_exp)
 SELECT 1,gen_random_uuid(),gen_random_uuid(),clock_timestamp()+interval '1 hour' FROM generate_series(1,501)
 RETURNING access_jti`);
  const keys = rows.map(row => redis.blacklistKeys.revoked(row.access_jti));
  t.after(() => redis.del(keys));
  const ready = redis.blacklistKeys.ready;
  await redis.del(ready);
  const run = redis.eval.bind(redis);
  const sizes = [];
  t.mock.method(redis, 'eval', async (script, options) => {
    assert.notEqual(await redis.get(ready), '1');
    sizes.push(options.keys.length - 1);
    if (sizes.length === 2) throw new Error('第二批失败');
    return run(script, options);
  });
  assert.equal((await api.current(pair)).statusCode, 503);
  assert.notEqual(await redis.get(ready), '1');
  const connect = t.mock.method(db, 'connect');
  const results = await Promise.all(Array.from({ length: 6 }, () => api.current(pair)));
  assert.ok(results.every(r => r.statusCode === 200));
  assert.equal(connect.mock.calls.filter(call => call.arguments.length === 0).length, 1); // 仅恢复事务直接获取连接
  assert.deepEqual(sizes, [500, 1, 500, 1, 0]);
  assert.equal(await redis.get(ready), '1');
  assert.ok((await redis.mGet(keys)).every(v => v === '1'));
  await restore(db, redis);
  assert.equal(sizes.length, 5);
});

test('改密仅审计有效访问令牌，同时关闭仍可刷新的会话', async () => {
  const expired = await login();
  const refreshOnly = await login();
  const first = await login();
  const second = await login();
  await db.query(
    `UPDATE app.authorizations SET access_exp=now()-interval '1 hour',
 refresh_exp=CASE WHEN uuid=$1 THEN now()-interval '1 minute' ELSE refresh_exp END
 WHERE uuid IN ($1,$2)`,
    [expired.id, refreshOnly.id]
  );
  empty(await api.change(first, password, 'changed'));
  unauthorized(await api.refresh(refreshOnly));
  const { rows } = await db.query('SELECT auth_uuid FROM app.authorizations_blacklist');
  assert.deepEqual(rows.map(row => row.auth_uuid).sort(), [first.id, second.id].sort());
  assert.equal(
    (await db.query('SELECT uuid FROM app.authorizations WHERE is_del=0')).rows[0].uuid,
    expired.id
  );
  for (const pair of [expired, refreshOnly])
    assert.equal(
      await redis.get(redis.blacklistKeys.revoked(decodeJwt(pair.access_token).jti)),
      null
    );
});

test('ACL 原文密码连接非零库，恢复撤销键并隔离前缀', async t => {
  const currentPort = testRedisPort();
  const dir = await temporary(t);
  const username = 'acl_' + randomBytes(6).toString('hex');
  const secret = ' Raw:P@ss 字 ' + randomBytes(12).toString('hex');
  for (const file of ['jwt', 'sub'])
    writeFileSync(dir + '/' + file, randomBytes(32).toString('hex'));
  writeFileSync(dir + '/redis', secret + '\r\n');
  const settings = loadConfig({
    ...env,
    AUTH__MODE: 'verify',
    AUTH__JWT_KEY_FILE: dir + '/jwt',
    AUTH__SUB_KEY_FILE: dir + '/sub',
    REDIS__HOST: '127.0.0.1',
    REDIS__PORT: String(currentPort),
    REDIS__USERNAME: username,
    REDIS__PASSWORD_FILE: dir + '/redis',
    REDIS__DB: '7',
    REDIS__KEY_PREFIX: username
  }).auth.redis;
  const pair = await login();
  empty(await api.logout(pair));
  const { jti } = decodeJwt(pair.access_token);
  const keys = [username + ':auth:ready', username + ':auth:revoked:' + jti];
  const client = createRedis({ ...settings, reconnectStrategy: false });
  const observer = createRedis({
    host: '127.0.0.1',
    port: currentPort,
    reconnectStrategy: false,
    password: redisPassword,
    database: 7
  });
  await redis.sendCommand([
    'ACL',
    'SETUSER',
    username,
    'on',
    '>' + secret,
    '~' + username + ':auth:*',
    '+select',
    '+eval',
    '+get',
    '+set',
    '+pexpireat',
    '+mget'
  ]);
  try {
    await observer.connect();
    await client.connect();
    await restore(db, client);
    assert.deepEqual(await observer.mGet(keys), ['1', '1']);
    assert.deepEqual(await redis.mGet(keys), [null, null]);
    assert.equal(await observer.get('auth:revoked:' + jti), null);
    await assert.rejects(client.get('auth:ready'), /NOPERM/);
    await assert.rejects(checkBlacklist({ redis: client }, jti), { errcode: 100403 });
  } finally {
    if (client.isOpen) client.destroy();
    await redis.sendCommand(['ACL', 'DELUSER', username]);
    if (observer.isOpen) {
      try {
        await observer.del(keys);
      } finally {
        observer.destroy();
      }
    }
  }
});
