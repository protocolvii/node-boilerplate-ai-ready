import { temporary } from '../helpers/logging.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import { env } from '../helpers/app.js';

for (const signal of ['SIGTERM', 'SIGINT']) {
  test('真实服务收到 ' + signal + ' 后正常退出', { timeout: 10000 }, async t => {
    const dir = await temporary(t);
    const child = fork('src/server.js', {
      env: {
        ...env,
        LOG__DIR: dir,
        LOG__LEVEL: 'info',
        NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE
      }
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
    const rows = (await readFile(dir + '/test/worker-0/current.log', 'utf8'))
      .trim()
      .split('\n')
      .map(JSON.parse);
    assert.equal(rows.at(-1).message, '服务已关闭');
    assert.equal(
      rows.find(r => r.category === 'access').request_id,
      response.headers.get('x-request-id')
    );
  });
}
