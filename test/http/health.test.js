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
