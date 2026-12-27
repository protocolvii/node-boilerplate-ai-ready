import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { parse, readYaml, maxBytes, sizeError } from './contract/parse.js';
import { execFileSync, spawnSync } from 'node:child_process';
import { inventory } from './contract/routes.js';
import { load, sync } from './contract/files.js';
import { isDeepStrictEqual } from 'node:util';

const [command, repo, revision] = process.argv.slice(2);
const routes = command === 'sync' ? null : await inventory();

const print = line => process.stdout.write(line + '\n');
function diff(old, doc) {
  const list = doc =>
    new Map(
      Object.entries(doc.paths ?? {}).flatMap(([path, item]) =>
        Object.entries(item)
          .filter(([, op]) => op.operationId)
          .map(([method, op]) => [
            op.operationId,
            { method, path, op, parameters: item.parameters }
          ])
      )
    );
  const before = list(old),
    after = list(doc);
  const shared = !isDeepStrictEqual(old.components, doc.components);
  if (shared) print('共享组件变化，复核全部操作');
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const state = !before.has(id)
      ? '新增'
      : !after.has(id)
        ? '删除'
        : !isDeepStrictEqual(before.get(id), after.get(id))
          ? '变更'
          : '保留';
    const { method, path } = after.get(id) ?? before.get(id);
    print([state, id, method, path].join(' '));
  }
}
function baseline(file) {
  const base = process.env.CONTRACT_BASE ?? 'HEAD';
  assert.match(base, /^[a-zA-Z0-9][\w./~^-]*$/);
  const path = 'contracts/' + file;
  const result = spawnSync('git', ['show', base + ':' + path], {
    encoding: 'utf8',
    maxBuffer: maxBytes
  });
  if (result.error?.code === 'ENOBUFS') throw sizeError();
  if (result.error) throw result.error;
  if (result.status === 0) return parse(result.stdout);
  if (process.env.CONTRACT_BASE) execFileSync('git', ['rev-parse', '--verify', base + '^{commit}']);
  return null;
}
const previous = baseline('CONTRACT.yaml');
if (command === 'sync') {
  if (previous?.mode === 'upstream') checkBaseline(load(null));
  sync(repo, revision);
}
if (command === 'inspect' || command === 'sync') {
  const path = 'contracts/openapi.yaml';
  diff(baseline('openapi.yaml') ?? {}, existsSync(path) ? parse(readYaml(path)) : {});
}
const contract = load(routes);
checkBaseline(contract);
if (!contract) print('未接入外部契约，仅检查内部路由和错误码规范。');
else {
  const { metadata } = contract;
  print(JSON.stringify(metadata));
  if (metadata.status === 'draft') print('草稿预检，不作为冻结验收。');
  if (metadata.mode === 'upstream') print('已检查本地快照，未核验远程一致性。');
}
if (command === 'test' && contract)
  execFileSync(process.execPath, ['scripts/test-db.js'], { stdio: 'inherit' });

function checkBaseline(contract) {
  if (previous?.mode === 'upstream') {
    const next = contract?.metadata;
    assert.equal(next?.mode, 'upstream', '禁止移除只读角色');
    assert.equal(next.source, previous.source, '禁止更换来源');
    if (next.commit === previous.commit)
      assert.equal(next.sha256, previous.sha256, '同一提交的只读锁发生变化');
  }
}
