import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestApp } from '../helpers/app.js';

test('关闭一个实例后另一个仍可独立响应存活检查', async t => {
  const first = createTestApp(t);
  const second = createTestApp(t);
  await first.ready();
  await first.close();
  await assert.rejects(first.inject('/health/live'));
  const response = await second.inject('/health/live');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: 'ok' });
  assert.equal(second.server.listening, false);
});

test('禁止响应 Schema，普通 JSON 保留额外字段', async t => {
  const app = createTestApp(t);
  assert.throws(
    () => app.get('/blocked', { schema: { response: {} } }, async () => ({})),
    /schema\.response/
  );
  app.get('/fields', async () => ({ id: 1, extra: true }));
  assert.deepEqual((await app.inject('/fields')).json(), { id: 1, extra: true });
});

test('未配置数据库、依赖超时和退出中的探测均返回统一错误', async t => {
  const app = createTestApp(t);
  async function unavailable() {
    const response = await app.inject('/health/ready');
    assert.equal(response.statusCode, 503);
    assert.ok(response.headers['x-request-id']);
    assert.deepEqual(response.json(), { errcode: 400013, errmsg: '服务暂不可用' });
  }
  await unavailable();
  let finish;
  let calls = 0;
  app.db = {
    query: () =>
      new Promise(resolve => {
        calls++;
        finish = resolve;
      })
  };
  await Promise.all([unavailable(), unavailable()]);
  assert.equal(calls, 1);
  const during = unavailable();
  await new Promise(resolve => setImmediate(resolve));
  app.draining = true;
  finish();
  await during;
  await unavailable();
});

test('verify 无库时仅探测撤销标记，配置数据库后同时探测数据库', async t => {
  const app = createTestApp(t);
  app.auth = { mode: 'verify' };
  let ready = '1';
  app.redis = { blacklistKeys: { ready: 'auth:ready' }, get: async () => ready };
  const probe = async () => (await app.inject('/health/ready')).statusCode;
  assert.equal(await probe(), 200);
  ready = null;
  assert.equal(await probe(), 503);
  ready = '1';
  app.db = {
    query: async () => {
      throw new Error();
    }
  };
  assert.equal(await probe(), 503);
});
