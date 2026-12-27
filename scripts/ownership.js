import { lstatSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function validateOwnership(config) {
  const { mode, service, owned, external = [], externalBaseline = [] } = config;
  const shared = mode === 'shared';
  const valid = name =>
    typeof name === 'string' && /^[a-z][a-z0-9_]*$/.test(name) && name.length <= 63;
  if (
    !['standalone', 'shared'].includes(mode) ||
    !valid(service) ||
    !valid(service + '_schema_migrations')
  )
    throw new Error('非法 mode 或 service');
  for (const list of [owned, external]) {
    if (!Array.isArray(list) || ![...list].every(valid)) throw new Error('非法 owned 或 external');
  }
  const names = [...owned, ...external];
  if (
    new Set(names).size !== names.length ||
    names.some(name => name.endsWith('_schema_migrations') || name.endsWith('_external_baseline'))
  )
    throw new Error('表名重复、交叉或与管理表冲突');
  if (
    !Array.isArray(externalBaseline) ||
    ![...externalBaseline].every(
      file => typeof file === 'string' && /^db\/external\/[\w.-]+\.sql$/.test(file)
    ) ||
    new Set(externalBaseline).size !== externalBaseline.length
  )
    throw new Error('非法 externalBaseline');
  if (!shared && (external.length || externalBaseline.length))
    throw new Error('独立项目不能配置外部依赖');
  return {
    mode,
    shared,
    service,
    owned,
    external,
    externalBaseline,
    dir: shared ? 'db/service-migrations' : 'db/migrations',
    table: shared ? 'app.' + service + '_schema_migrations' : 'public.schema_migrations'
  };
}

export async function loadOwnership(file = 'db/ownership.js', { required = false } = {}) {
  if (lstatSync(file, { throwIfNoEntry: false }))
    return validateOwnership(await import(pathToFileURL(file).href));
  if (required) throw new Error('发布缺少 db/ownership.js');
  return validateOwnership({ mode: 'standalone', service: 'backend', owned: [] });
}
export const ownership = await loadOwnership();
