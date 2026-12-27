import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestApp } from '../helpers/app.js';

test('公开的 hello 接口无需登录即返回问候', async t => {
  const app = createTestApp(t);
  const response = await app.inject('/hello');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { msg: 'hello node-boilerplate-ai-ready' });
  assert.ok(response.headers['x-request-id']);
});
