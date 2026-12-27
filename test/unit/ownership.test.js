import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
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

test('发布禁止缺失归属、预期缺失或不符', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'db'));
  const file = join(cwd, 'db/ownership.js');
  const reject = (mode, service, reason) => {
    const result = spawnSync(process.execPath, [resolve('scripts/release-db.js')], {
      cwd,
      encoding: 'utf8',
      env: { RELEASE_DB_MODE: mode, RELEASE_DB_SERVICE: service }
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
  };
  writeFileSync(file, "export const mode='shared',service='device',owned=[];");
  reject('shared', 'other', /归属不符/);
  reject('standalone', 'device', /归属不符/);
  reject(undefined, undefined, /归属不符/);
  rmSync(file);
  reject('standalone', 'backend', /发布缺少/);
});

test('切换模式后仍检查另一目录的历史和版本', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'migrations-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd });
  const check = () =>
    execFileSync(process.execPath, [resolve('scripts/check-migrations.js')], {
      cwd,
      env: { ...process.env, MIGRATIONS_BASE: 'HEAD' },
      stdio: 'pipe'
    });
  const dirs = ['db/migrations', 'db/service-migrations'];
  const name = '20260101000000_create.sql';
  for (const dir of dirs) {
    mkdirSync(join(cwd, dir), { recursive: true });
    writeFileSync(join(cwd, dir, name), 'original');
  }
  git('init', '-q');
  git('add', 'db');
  git(
    '-c',
    'user.name=fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'commit',
    '--no-gpg-sign',
    '-qm',
    'baseline'
  );
  for (const [i, mode] of ['shared', 'standalone'].entries()) {
    writeFileSync(
      join(cwd, 'db/ownership.js'),
      `export const mode='${mode}',service='device',owned=[];`
    );
    check();
    const dir = join(cwd, dirs[i]);
    writeFileSync(join(dir, name), 'changed');
    assert.throws(check, /禁止修改已发布迁移/);
    writeFileSync(join(dir, name), 'original');
    const duplicate = join(dir, '20260101000000_other.sql');
    writeFileSync(duplicate, '');
    assert.throws(check, /时间戳重复/);
    rmSync(duplicate);
  }
});
