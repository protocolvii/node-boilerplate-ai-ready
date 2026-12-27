import assert from 'node:assert/strict';
import { cpSync, lstatSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { load } from './files.js';

const dir = 'contracts';
const assets = ['openapi.yaml', 'modules', 'examples', 'CONTRACT.yaml'];
const fixture = join(import.meta.dirname, '../../test/fixtures/origin');
assert.ok(lstatSync(dir).isDirectory(), '需要本地 contracts 目录');
const existing = readdirSync(dir);
assert.ok(!existing.includes('CONTRACT.yaml'), '已存在 CONTRACT.yaml，拒绝覆盖角色和来源');
for (const name of assets) assert.ok(!existing.includes(name), '拒绝覆盖 contracts/' + name);
assert.ok(lstatSync(join(dir, 'error-codes.yaml')).isFile(), '需要本地项目码登记表');

// 先用现有项目码核对草稿，确认版本、引用及必需文件后再写入。
const stage = mkdtempSync(join(tmpdir(), 'contract-init-'));
try {
  cpSync(join(dir, 'error-codes.yaml'), join(stage, 'error-codes.yaml'));
  for (const name of assets) cpSync(join(fixture, name), join(stage, name), { recursive: true });
  const { metadata } = load(null, stage);
  assert.equal(metadata.mode, 'origin');
  assert.equal(metadata.status, 'draft');
  for (const name of assets)
    cpSync(join(stage, name), join(dir, name), {
      recursive: true,
      force: false,
      errorOnExist: true
    });
} finally {
  rmSync(stage, { recursive: true, force: true });
}
process.stdout.write(
  '已创建 origin 草稿，请在 contracts/CONTRACT.yaml 填写实际 source。\nnpm run contract:inspect\nnpm run contract:check\nnpm run test:contract\n'
);
