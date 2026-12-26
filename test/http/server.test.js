import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import { env } from '../helpers/app.js';

for (const signal of ['SIGTERM', 'SIGINT']) {
  test('真实服务收到 ' + signal + ' 后正常退出', { timeout: 10000 }, async t => {
    const child = fork('src/server.js', {
      env: { ...env, NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE }
    });
    t.after(() => {
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    });
    const exit = once(child, 'exit');
    const [ready] = await Promise.race([once(child, 'message'), exit]);
    assert.ok(ready?.port, '服务未报告监听端口');
    const { port } = ready;
    const response = await fetch('http://127.0.0.1:' + port + '/health/live');
    assert.equal(response.status, 200);
    await response.text();
    child.kill(signal);
    assert.deepEqual(await exit, [0, null]);
  });
}
