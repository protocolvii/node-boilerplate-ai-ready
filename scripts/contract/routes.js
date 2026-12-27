import assert from 'node:assert/strict';
import { buildApp } from '../../src/app.js';
import { config } from '../../test/helpers/auth.js';

// 独立于路由注册和外部快照，保留五个内置操作的协议基线。
export const baseline = {
  login: ['POST /authorizations', null, 200, [100400, 100401]],
  refresh: ['PUT /authorizations/{auth_uuid}', 'ROLE_REFRESH_TOKEN', 200, []],
  logout: ['DELETE /authorizations/{auth_uuid}', 'ROLE_MEMBER', 204, []],
  current: ['GET /user', 'ROLE_MEMBER', 200, []],
  changePassword: ['PUT /user/password', 'ROLE_MEMBER', 204, [100301, 100407]]
};

export const exemptions = new Set(['GET /health/live', 'GET /health/ready', 'GET /hello']);

export async function registered(mode) {
  const settings = config();
  if (mode === 'disabled') settings.auth = undefined;
  else settings.auth.mode = mode;
  const app = buildApp({ config: settings });
  const routes = new Map();

  app.addHook('onRoute', ({ method, url, config, schema, handler }) => {
    if (method === 'HEAD') return;
    // 路由规范检查先于契约过滤：被忽略的端点同样要有唯一 operationId 和 scope 声明。
    const key = method + ' ' + url.replace(/:([\w-]+)/g, '{$1}');
    const { operationId, scope } = config ?? {};
    assert.ok(operationId && !routes.has(operationId), key + ' 缺失或重复 operationId');
    assert.ok(scope === null || typeof scope === 'string', key + ' 缺少 scope 声明');
    assert.equal(schema?.response, undefined, key);
    assert.ok(config?.contract !== false || exemptions.has(key), key + ' 禁止 contract:false');
    routes.set(operationId, { key, scope, schema, handler });
  });
  try {
    await app.ready();
    return routes;
  } finally {
    await app.close();
  }
}

export async function inventory() {
  const routes = await registered('full');
  const ignored = new Set();
  for (const [id, { key }] of routes) {
    if (!exemptions.has(key)) continue;
    ignored.add(key);
    routes.delete(id);
  }
  Object.defineProperty(routes, 'ignored', { value: ignored });
  for (const [id, [key, scope]] of Object.entries(baseline)) {
    assert.equal(routes.get(id)?.key, key, id);
    assert.equal(routes.get(id).scope, scope, id);
  }
  return routes;
}
