import { temporary } from '../helpers/logging.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { fork, spawnSync } from 'node:child_process';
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

test('监听失败由入口刷新 fatal 后以非零状态退出', async t => {
  const dir = await temporary(t);
  const server = createServer();
  server.listen(0, env.APP__HOST);
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const result = spawnSync(process.execPath, ['src/server.js'], {
    env: {
      ...env,
      APP__PORT: String(server.address().port),
      LOG__DIR: dir,
      NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE
    },
    timeout: 5000,
    encoding: 'utf8'
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /监听失败/);
  const row = JSON.parse(await readFile(dir + '/test/worker-0/current.log', 'utf8'));
  assert.equal(row.level, 'fatal');
  assert.equal(row.err.code, 'EADDRINUSE');
  assert.equal(row.err.stack, undefined);
});
