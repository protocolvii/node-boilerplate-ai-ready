import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'node:http';
import { once } from 'node:events';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { capture } from '../helpers/logging.js';
import { env } from '../helpers/app.js';

function fixture(t) {
  const { read, logger } = capture();
  const app = buildApp({ config: loadConfig(env), logger });
  t.after(() => app.close());
  return { app, read };
}

test('并发请求、路由解析失败和异常均使用独立标识和唯一终态', async t => {
  const { app, read } = fixture(t);
  app.post('/echo/:key', async request => {
    request.log.debug({ data: { index: request.body.index } }, '收到请求');
    return request.body;
  });
  app.get('/fail', async () => {
    throw new Error('CANARY');
  });
  const responses = await Promise.all([
    ...Array.from({ length: 20 }, (_, index) =>
      app.inject({
        url: '/echo/CANARY?q=CANARY',
        method: 'POST',
        headers: { 'x-request-id': 'CANARY', authorization: 'CANARY' },
        payload: { index, name: 'CANARY' }
      })
    ),
    app.inject('/fail'),
    app.inject('/missing/CANARY'),
    app.inject('/%ZZ')
  ]);
  const rows = read();
  assert.doesNotMatch(JSON.stringify(rows), /CANARY/);
  assert.equal(new Set(responses.map(r => r.headers['x-request-id'])).size, responses.length);
  for (const [index, response] of responses.entries()) {
    const group = rows.filter(r => r.request_id === response.headers['x-request-id']);
    const access = group.filter(r => r.category === 'access');
    assert.equal(access.length, 1);
    assert.equal(access[0].http.status_code, response.statusCode);
    if (index < 20) {
      assert.equal(access[0].http.route, '/echo/:key');
      assert.equal(group[0].data.index, index);
    }
  }
  assert.equal(rows.length, responses.length + 21);
  const errors = rows.filter(r => r.level === 'error');
  assert.equal(errors.length, 1);
  assert.match(errors[0].err.stack, /logging.test.js/);
  assert.equal(errors[0].request_id, responses[20].headers['x-request-id']);
  assert.equal(errors[0].errcode, 400008);
});

for (const status of [408, 499]) {
  test('真实连接终态 ' + status + ' 只记录一次', { timeout: 5000 }, async t => {
    const { app, read } = fixture(t);
    const { promise, resolve } = Promise.withResolvers();
    app.get('/wait', (request, reply) => {
      if (status === 408) request.raw.socket.setTimeout(50);
      resolve(once(reply.raw, 'close'));
    });
    const url = await app.listen({ host: '127.0.0.1', port: 0 });
    const client = get(url + '/wait');
    client.on('error', () => {});
    t.after(() => client.destroy());
    if (status === 499) app.server.once('request', () => client.destroy());
    await promise;
    assert.deepEqual(
      read()
        .filter(r => r.category === 'access')
        .map(r => r.http.status_code),
      [status]
    );
  });
}
