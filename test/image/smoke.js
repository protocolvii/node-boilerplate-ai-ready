import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdirSync, chmodSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { temporary, validate } from '../helpers/logging.js';
import { inflight } from '../helpers/inflight.js';
import { createTestDatabase } from '../helpers/database.js';
import { initializeAdmin } from '../../src/api/user/accounts.js';
import vector from '../fixtures/password.json' with { type: 'json' };

const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', timeout: 120000 }).trim();
const project = process.env.TEST_COMPOSE_PROJECT ?? 'node-ai-backend-image-test';
const compose = (...args) =>
  docker('compose', '-p', project, '--env-file', '/dev/null', '-f', 'compose.test.yaml', ...args);
async function until(check) {
  const end = Date.now() + 30000;
  do {
    if (await check()) return;
    await delay(150);
  } while (Date.now() < end);
  assert.fail('等待镜像状态超时');
}
function rows(text) {
  return text
    .trim()
    .split('\n')
    .map(line => {
      const row = JSON.parse(line);
      assert.ok(validate(row), JSON.stringify(validate.errors));
      return row;
    });
}
test('部署镜像', async t => {
  assert.match(project, /^node-ai-backend-image-test-[a-z0-9_-]+$/);
  const dir = await temporary(t);
  const image = 'backend-smoke:' + randomUUID();
  docker('build', '-q', '-f', 'build/Dockerfile', '-t', image, '.');
  const containers = [];
  t.after(() => {
    if (containers.length) docker('rm', '-f', ...containers);
    docker('rmi', image);
  });
  mkdirSync(dir + '/secrets', { mode: 0o755 });
  const secrets = {
    postgres: 'test_only',
    redis: 'ab'.repeat(32),
    jwt: randomBytes(32).toString('hex'),
    sub: randomBytes(32).toString('hex')
  };
  for (const [name, value] of Object.entries(secrets))
    writeFileSync(dir + '/secrets/' + name, value, { mode: 0o644 });
  const logs = dir + '/logs';
  mkdirSync(logs);
  chmodSync(logs, 0o777);
  const db = await createTestDatabase();
  try {
    await initializeAdmin(db, 'admin', vector.password);
  } finally {
    await db.end();
  }
  const env = {
    APP__HOST: '0.0.0.0',
    APP__PORT: '3000',
    WEB_CONCURRENCY: '2',
    DB__HOST: 'postgres',
    DB__PORT: '5432',
    DB__USER: 'backend_test',
    DB__NAME: 'backend_test',
    DB__PASSWORD_FILE: '/run/secrets/postgres',
    REDIS__HOST: 'redis',
    REDIS__PORT: '6379',
    REDIS__PASSWORD_FILE: '/run/secrets/redis',
    AUTH__JWT_KEY_FILE: '/run/secrets/jwt',
    AUTH__SUB_KEY_FILE: '/run/secrets/sub'
  };
  const flags = values => Object.entries(values).flatMap(([k, v]) => ['-e', k + '=' + v]);
  const mount = ['-v', dir + '/secrets:/run/secrets:ro'];
  function safe(output) {
    for (const value of [...Object.values(secrets), 'invalid-canary', vector.password])
      assert.ok(!output.includes(value), '日志泄漏测试值');
  }
  await t.test('缺少端口时拒绝启动，凭证与配置值不外泄', () => {
    for (const values of [
      { ...env, APP__PORT: undefined },
      { ...env, WEB_CONCURRENCY: 'invalid-canary' }
    ]) {
      if (values.APP__PORT === undefined) delete values.APP__PORT;
      const failure = spawnSync('docker', ['run', '--rm', ...mount, ...flags(values), image], {
        encoding: 'utf8',
        timeout: 10000
      });
      assert.equal(failure.status, 1);
      safe(failure.stdout + failure.stderr);
      assert.match(failure.stderr, /APP__PORT|WEB_CONCURRENCY/);
    }
  });
  function launch(values) {
    const id = docker(
      'run',
      '-d',
      '--name',
      'smoke-' + randomUUID(),
      '--network',
      project + '_default',
      '-p',
      '127.0.0.1::3000',
      ...mount,
      '-v',
      logs + ':/app/logs',
      ...flags(values),
      image
    );
    containers.push(id);
    return { id, base: 'http://' + docker('port', id, '3000/tcp') };
  }
  const { id, base } = launch(env);
  const call = (url, options = {}) =>
    fetch(base + url, {
      signal: AbortSignal.timeout(2500),
      headers: { connection: 'close' },
      ...options
    });
  const ready = (target = base) =>
    until(async () => {
      try {
        const res = await fetch(target + '/health/ready', {
          signal: AbortSignal.timeout(2500),
          headers: { connection: 'close' }
        });
        await res.text();
        return res.ok;
      } catch {
        return false;
      }
    });
  const files = [0, 1].map(i => logs + '/production/worker-' + i);
  const read = path =>
    readdirSync(path)
      .filter(f => /^app\.\d+\.log$/.test(f))
      .map(f => readFileSync(path + '/' + f, 'utf8'))
      .join('');
  await ready();
  await t.test('测试环境超时退出，核对 worker 与 PM2 各自状态', async () => {
    const timed = launch({
      ...env,
      NODE_ENV: 'test',
      LOG__LEVEL: 'info',
      WEB_CONCURRENCY: '1',
      APP__SHUTDOWN_TIMEOUT: '500'
    });
    await ready(timed.base);
    const { req, response } = await inflight(timed.base);
    try {
      docker('kill', '--signal=TERM', timed.id);
      assert.equal(await response, null);
      await until(() => docker('inspect', '-f', '{{.State.Running}}', timed.id) === 'false');
      const output = spawnSync('docker', ['logs', timed.id], { encoding: 'utf8' });
      assert.match(output.stderr, /服务关闭超时/);
      assert.match(output.stderr, /exited with code \[1\]/);
      assert.equal(docker('wait', timed.id), '0');
    } finally {
      req.destroy();
    }
  });
  await t.test('非 root 双 worker 集群与精简运行文件', () => {
    const info = docker(
      'exec',
      id,
      'sh',
      '-ec',
      'test "$(id -u)" != 0; for f in .env.local test docs contracts node_modules/eslint node_modules/prettier; do test ! -e "$f"; done; node -v; touch logs/probe; mv logs/probe logs/moved; rm logs/moved'
    );
    assert.equal(info, 'v22.23.2');
    assert.deepEqual(readdirSync(logs + '/production').sort(), ['worker-0', 'worker-1']);
  });
  await t.test('真实 HTTP 探针与请求标识', async () => {
    for (const path of ['live', 'ready']) {
      const res = await call('/health/' + path);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { status: 'ok' });
      assert.match(
        res.headers.get('x-request-id'),
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
      );
    }
  });
  await t.test('跨 worker 并发刷新仅一次成功，旧令牌失效', async () => {
    const login = await call('/authorizations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: vector.password })
    });
    assert.equal(login.status, 200);
    const pair = await login.json();
    const auth = token => ({ authorization: 'Bearer ' + token, connection: 'close' });
    const refresh = () =>
      call('/authorizations/' + pair.id, { method: 'PUT', headers: auth(pair.refresh_token) });
    const results = await Promise.all(Array.from({ length: 8 }, refresh));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 401, 401, 401, 401, 401, 401, 401]);
    const ids = results.map(r => r.headers.get('x-request-id'));
    await until(() => files.every(path => ids.some(id => read(path).includes(id))));
    assert.equal((await refresh()).status, 401);
    assert.equal((await call('/user', { headers: auth(pair.access_token) })).status, 401);
  });
  for (const service of ['redis', 'postgres'])
    await t.test(service + ' 停止时拒绝就绪，重启后恢复', async () => {
      compose('stop', service);
      try {
        const res = await call('/health/ready');
        assert.equal(res.status, 503);
        assert.ok(res.headers.get('x-request-id'));
        assert.deepEqual(await res.json(), { errcode: 400013, errmsg: '服务暂不可用' });
        assert.equal((await call('/health/live')).status, 200);
      } finally {
        compose('start', service);
      }
      await ready();
    });
  await t.test('SIGTERM 后在途请求完成，PM2 与两个 worker 正常退出', async () => {
    const { req, response } = await inflight(
      base,
      JSON.stringify({ username: 'admin', password: vector.password })
    );
    try {
      docker('kill', '--signal=TERM', id);
      await until(() => files.every(path => read(path).includes('服务开始关闭')));
      req.end('}');
      assert.equal(await response, 200);
      await until(() => docker('inspect', '-f', '{{.State.Running}}', id) === 'false');
      assert.equal(docker('wait', id), '0');
    } finally {
      req.destroy();
    }
  });
  await t.test('stdout 与各 worker JSON Lines、末条日志和退出码', () => {
    const output = spawnSync('docker', ['logs', id], { encoding: 'utf8' });
    safe(output.stdout + output.stderr);
    assert.equal(rows(output.stdout)[0].data.workers, 2);
    assert.equal(output.stderr.match(/starting in -cluster mode-/g)?.length, 2);
    assert.equal(output.stderr.match(/exited with code \[0\]/g)?.length, 2);
    for (const path of files) {
      const text = read(path);
      safe(text);
      assert.equal(rows(text).at(-1).message, '服务已关闭');
    }
  });
});
