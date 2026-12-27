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

// 健康探针属运维端点；config.contract === false 表示后端自有端点（如 hello），
// 两者都不进业务契约：路由清单不收它们，契约里写了也跳过对照。
const excluded = url => url === '/health/live' || url === '/health/ready';

export async function inventory() {
  const app = buildApp({ config: config() });
  const routes = new Map();
  const ignored = new Set();
  app.addHook('onRoute', ({ method, url, config, schema, handler }) => {
    if (method === 'HEAD') return;
    // 路由规范检查先于契约过滤：被忽略的端点同样要有唯一 operationId 和 scope 声明。
    const key = method + ' ' + url.replace(/:(\w+)/g, '{$1}');
    const { operationId, scope } = config ?? {};
    assert.ok(operationId && !routes.has(operationId), key + ' 缺失或重复 operationId');
    assert.ok(scope === null || typeof scope === 'string', key + ' 缺少 scope 声明');
    assert.equal(schema?.response, undefined, key);
    if (excluded(url) || config?.contract === false) {
      ignored.add(key);
      return;
    }
    routes.set(operationId, { key, scope, schema, handler });
  });
  Object.defineProperty(routes, 'ignored', { value: ignored });
  try {
    await app.ready();
    for (const [id, [key, scope]] of Object.entries(baseline)) {
      assert.equal(routes.get(id)?.key, key, id);
      assert.equal(routes.get(id).scope, scope, id);
    }
    return routes;
  } finally {
    await app.close();
  }
}
