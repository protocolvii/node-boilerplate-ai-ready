import { execFileSync, spawnSync } from 'node:child_process';
import { inventory } from './contract/routes.js';
import { load, parse, sync } from './contract/files.js';
import { isDeepStrictEqual } from 'node:util';

const [command, repo, revision] = process.argv.slice(2);
const routes = await inventory();
if (command === 'sync') sync(repo, revision, routes);
const contract = load(routes);
const print = line => process.stdout.write(line + '\n');
if (!contract) print('未接入外部契约，仅检查内部路由和错误码规范。');
else {
  const { metadata, doc } = contract;
  print(JSON.stringify(metadata));
  if (metadata.status === 'draft') print('草稿预检，不作为冻结验收。');
  if (metadata.mode === 'upstream') print('已检查本地快照，未核验远程一致性。');
  if (command === 'inspect' || command === 'sync') {
    const base = process.env.CONTRACT_BASE ?? 'HEAD';
    const previous = spawnSync('git', ['show', base + ':contracts/openapi.yaml'], {
      encoding: 'utf8'
    });
    const old = previous.status === 0 ? parse(previous.stdout) : {};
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
}
if (command === 'test' && contract)
  execFileSync(process.execPath, ['scripts/test-db.js'], { stdio: 'inherit' });
