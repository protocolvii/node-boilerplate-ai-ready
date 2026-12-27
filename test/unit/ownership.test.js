import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadOwnership, validateOwnership } from '../../scripts/ownership.js';

test('仅缺失文件默认独立模式，模块解析失败直接抛错', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ownership-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'ownership.mjs');
  assert.equal((await loadOwnership(file)).table, 'public.schema_migrations');
  writeFileSync(file, "import './missing.mjs'");
  await assert.rejects(loadOwnership(file), { code: 'ERR_MODULE_NOT_FOUND' });
});

test('归属拒绝非法名称、类型、冲突和目录越界，允许纯读取服务', () => {
  const config = { mode: 'shared', service: 'device', owned: [] };
  assert.equal(validateOwnership(config).table, 'app.device_schema_migrations');
  for (const change of [
    { mode: 'other' },
    { service: 1 },
    { service: 'Device' },
    { owned: null },
    { owned: ['app.device'] },
    { external: 'users' },
    { external: ['a', 'a'] },
    { owned: ['a', 'a'] },
    { owned: ['a'], external: ['a'] },
    { owned: ['device_schema_migrations'] },
    { externalBaseline: ['db/external/../schema.sql'] }
  ]) {
    assert.throws(() => validateOwnership({ ...config, ...change }));
  }
});
