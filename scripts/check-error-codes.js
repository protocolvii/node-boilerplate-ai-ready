import { parse } from './contract/parse.js';
import assert from 'node:assert/strict';
import registry from '../docs/system-error-codes.json' with { type: 'json' };
import { codes } from '../src/lib/error/codes.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
assert.equal(registry.length, 15);
assert.equal(new Set(registry.map(row => row.errcode)).size, 15);
assert.deepEqual(Object.keys(codes).sort(), registry.map(row => row.key).sort());
for (const { key, errcode, http } of registry) {
  assert.equal(codes[key].errcode, errcode, key);
  assert.equal(codes[key].http, http, key);
  assert.ok(codes[key].message, key);
}

// 采用 YAML 1.2 的 JSON 子集，运行时只加载生成的本地模块。
const project = parse(readFileSync('contracts/error-codes.yaml', 'utf8'));
const used = new Set(registry.map(row => row.errcode));
let doc =
  '# 项目错误码\n\n由 contracts/error-codes.yaml 生成，禁止手改。\n\n|名称|错误码|HTTP|含义|\n|---|---|---|---|\n';
for (const [key, { errcode, http, message }] of Object.entries(project)) {
  assert.match(key, /^[A-Z][A-Z_]+$/);
  assert.ok(
    !Object.hasOwn(codes, key) &&
      Number.isInteger(errcode) &&
      !used.has(errcode) &&
      (errcode < 400000 || errcode > 400999)
  );
  assert.ok(Number.isInteger(http) && http >= 400 && http < 500 && message);
  used.add(errcode);
  doc += '|' + [key, errcode, http, message].join('|') + '|\n';
}
for (const [filepath, source] of Object.entries({
  'src/lib/error/project.js':
    '// 由 contracts/error-codes.yaml 生成，禁止手改。\nexport const project = ' +
    JSON.stringify(project),
  'docs/error-codes.md': doc
})) {
  const output = await format(source, { ...(await resolveConfig(filepath)), filepath });
  if (process.argv.includes('--write')) writeFileSync(filepath, output);
  else assert.equal(readFileSync(filepath, 'utf8'), output, '请运行 npm run error-codes:generate');
}
