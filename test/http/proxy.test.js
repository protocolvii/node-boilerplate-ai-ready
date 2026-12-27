import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { env } from '../helpers/app.js';

const routes = async app => {
  app.get(
    '/ip',
    { config: { operationId: 'ip', scope: null, contract: false } },
    async request => ({ ip: request.ip })
  );
};

test('默认不信任代理头；配置可信代理后按 X-Forwarded-For 取真实客户端 IP', async t => {
  const direct = buildApp({ config: loadConfig(env), routes });
  t.after(() => direct.close());
  const a = await direct.inject({
    method: 'GET',
    url: '/ip',
    headers: { 'x-forwarded-for': '203.0.113.9' },
    remoteAddress: '10.0.0.2'
  });
  assert.equal(a.json().ip, '10.0.0.2');

  const proxied = buildApp({ config: loadConfig({ ...env, APP__TRUST_PROXY: 'true' }), routes });
  t.after(() => proxied.close());
  const b = await proxied.inject({
    method: 'GET',
    url: '/ip',
    headers: { 'x-forwarded-for': '203.0.113.9' },
    remoteAddress: '10.0.0.2'
  });
  assert.equal(b.json().ip, '203.0.113.9');
});
