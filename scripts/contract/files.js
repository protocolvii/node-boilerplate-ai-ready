import { checkProject } from './codes.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  rmSync,
  existsSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
  renameSync,
  lstatSync
} from 'node:fs';
import { join, dirname } from 'node:path';
import { parse, readYaml, checkSize } from './parse.js';
import { inspect } from './openapi.js';

const role = 'CONTRACT.yaml';
const managed = /^(?:openapi\.yaml|error-codes\.yaml|(?:modules|examples)\/[\w-]+\.md)$/;
const digest = files =>
  createHash('sha256')
    .update(JSON.stringify(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))))
    .digest('hex');
function read(dir) {
  assert.ok(!lstatSync(dir).isSymbolicLink());
  const files = {};
  for (const name of [role, 'openapi.yaml', 'error-codes.yaml', 'modules', 'examples']) {
    const path = join(dir, name);
    if (!existsSync(path)) continue;
    assert.ok(!lstatSync(path).isSymbolicLink());
    if (['modules', 'examples'].includes(name)) {
      for (const item of readdirSync(path, { withFileTypes: true })) {
        const file = name + '/' + item.name;
        assert.ok(item.isFile() && managed.test(file), file);
        files[file] = readFileSync(join(dir, file), 'utf8');
      }
    } else files[name] = readYaml(path);
  }
  return files;
}
function declaration(files) {
  const metadata = parse(files[role]);
  const { mode, status, source, version, commit, pulled_at, sha256, tag } = metadata;
  assert.ok(['origin', 'upstream'].includes(mode));
  assert.ok(['draft', 'frozen'].includes(status));
  for (const value of [source, version]) assert.ok(typeof value === 'string' && value.trim());
  if (status === 'frozen') {
    assert.match(tag, /^[\w][\w.-]*$/);
    assert.ok(Array.isArray(metadata.scope) && metadata.scope.length);
  }
  if (mode === 'origin')
    assert.ok(
      !('sha256' in metadata || 'commit' in metadata || 'pulled_at' in metadata),
      'origin 不应含快照锁'
    );
  if (mode === 'upstream') {
    assert.match(commit, /^[a-f0-9]{40}$/);
    assert.ok(Number.isFinite(Date.parse(pulled_at)));
    assert.equal(
      sha256,
      digest({ ...files, [role]: JSON.stringify({ ...metadata, sha256: undefined }) }),
      '只读快照漂移'
    );
  }
  return metadata;
}
function validate(files, routes, previous) {
  const metadata = declaration(files);
  for (const file of ['openapi.yaml', 'error-codes.yaml', 'modules/auth.md', 'examples/auth.md'])
    assert.ok(files[file]?.trim(), '缺少 ' + file);
  const doc = parse(files['openapi.yaml']);
  assert.equal(doc.info.version, metadata.version);
  const project = parse(files['error-codes.yaml']);
  checkProject(project, previous);
  const operations = inspect(doc, routes, project);
  if (metadata.status === 'frozen')
    for (const id of metadata.scope) assert.ok(operations.has(id), '冻结范围含未知操作 ' + id);
  return { metadata, operations, doc };
}
export function load(routes, dir = 'contracts') {
  const files = read(dir);
  if (!Object.hasOwn(files, role)) {
    assert.deepEqual(Object.keys(files), ['error-codes.yaml'], '存在未声明角色的契约文件');
    return null;
  }
  return validate(files, routes);
}
export function sync(repo, revision, dir = 'contracts', rename = renameSync) {
  assert.match(revision, /^[a-f0-9]{40}$/);
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  const files = {};
  for (const path of git('ls-tree', '-r', '--name-only', revision, '--', 'contracts/')
    .trim()
    .split('\n')) {
    const name = path.slice('contracts/'.length);
    if (name === role || managed.test(name)) {
      const ref = revision + ':' + path;
      if (name.endsWith('.yaml')) checkSize(Number(git('cat-file', '-s', ref)));
      files[name] = git('show', ref);
    }
  }
  const old = read(dir);
  const previous = Object.hasOwn(old, role) ? declaration(old) : null;
  if (previous) assert.equal(previous.mode, 'upstream', '禁止覆盖 origin');
  else assert.deepEqual(Object.keys(old), ['error-codes.yaml']);
  const { metadata } = validate(files, null, parse(old['error-codes.yaml']));
  assert.equal(metadata.mode, 'origin');
  if (metadata.tag) {
    assert.match(metadata.tag, /^[\w][\w.-]*$/);
    assert.equal(git('rev-parse', 'refs/tags/' + metadata.tag + '^{commit}').trim(), revision);
  }
  if (previous) {
    assert.equal(metadata.source, previous.source, '来源变化');
    if (previous.commit === revision) {
      for (const name of Object.keys(files))
        if (name !== role) assert.equal(files[name], old[name], name + ' 与来源不符');
      return;
    }
  }
  for (const file of Object.keys(old))
    assert.ok(Object.hasOwn(files, file), '同步涉及删除，请人工审查 ' + file);
  const lock = {
    ...metadata,
    mode: 'upstream',
    commit: revision,
    pulled_at: new Date().toISOString()
  };
  files[role] = JSON.stringify(lock);
  lock.sha256 = digest(files);
  files[role] = JSON.stringify(lock, null, 2) + '\n';
  const workspace = mkdtempSync(join(dirname(dir), '.contract-sync-'));
  const staged = join(workspace, 'next');
  const backup = join(workspace, 'previous');
  try {
    // 保留 README 等非托管文件，托管文件只在暂存副本中重建。
    cpSync(dir, staged, { recursive: true, verbatimSymlinks: true });
    for (const [name, content] of Object.entries(files)) {
      const path = join(staged, name);
      mkdirSync(dirname(path), { recursive: true });
      if (Object.hasOwn(old, name)) rmSync(path);
      writeFileSync(path, content, { flag: 'wx' });
    }
    validate(read(staged), null, parse(old['error-codes.yaml']));
    rename(dir, backup);
    try {
      rename(staged, dir);
    } catch (error) {
      rename(backup, dir);
      throw error;
    }
    rmSync(backup, { recursive: true });
  } finally {
    // 回滚本身失败时保留原目录供恢复。
    if (!existsSync(backup)) rmSync(workspace, { recursive: true, force: true });
  }
}
