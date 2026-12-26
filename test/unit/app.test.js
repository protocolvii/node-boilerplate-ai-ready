import assert from 'node:assert/strict';
import { Server } from 'node:net';
import test from 'node:test';

test('导入、构建和就绪均不监听端口或增加信号处理器', async t => {
  const listen = t.mock.method(Server.prototype, 'listen', () => assert.fail('意外监听'));
  const counts = () => ['SIGTERM', 'SIGINT'].map(signal => process.listenerCount(signal));
  const before = counts();
  const { createTestApp } = await import('../helpers/app.js');
  const app = createTestApp(t);
  await app.ready();
  assert.equal(listen.mock.callCount(), 0);
  assert.deepEqual(counts(), before);
  assert.equal(app.server.listening, false);
});
