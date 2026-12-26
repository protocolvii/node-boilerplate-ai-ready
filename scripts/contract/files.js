import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
  renameSync,
  lstatSync
} from 'node:fs';
import { join, dirname } from 'node:path';
import { parsers } from 'prettier/plugins/babel';
import { inspect } from './openapi.js';

export function parse(text) {
  const result = JSON.parse(text);
  function unique(node) {
    if (node.type === 'ArrayExpression') node.elements.forEach(unique);
    if (node.type !== 'ObjectExpression') return;
    const keys = new Set();
    for (const { key, value } of node.properties) {
      assert.ok(!keys.has(key.value), '重复键 ' + key.value);
      keys.add(key.value);
      unique(value);
    }
  }
  unique(parsers.json.parse(text).node);
  return result;
}
const role = 'CONTRACT.yaml';
const managed = /^(?:openapi\.yaml|error-codes\.yaml|(?:modules|examples)\/[\w-]+\.md)$/;
const digest = files =>
  createHash('sha256')
    .update(JSON.stringify(Object.entries(files).sort(([a], [b]) => a.localeCompare(b))))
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
    } else files[name] = readFileSync(path, 'utf8');
  }
  return files;
}
function validate(files, routes) {
  const metadata = parse(files[role]);
  const { mode, status, source, version, commit, pulled_at, sha256, tag } = metadata;
  assert.ok(['origin', 'upstream'].includes(mode));
  assert.ok(['draft', 'frozen'].includes(status));
  for (const value of [source, version]) assert.ok(typeof value === 'string' && value.trim());
  if (status === 'frozen') assert.ok(tag && metadata.scope?.length);
  if (mode === 'upstream') {
    assert.match(commit, /^[a-f0-9]{40}$/);
    assert.ok(Number.isFinite(Date.parse(pulled_at)));
    assert.equal(
      sha256,
      digest({ ...files, [role]: JSON.stringify({ ...metadata, sha256: undefined }) }),
      '只读快照漂移'
    );
  }
  for (const file of ['openapi.yaml', 'error-codes.yaml', 'modules/auth.md', 'examples/auth.md'])
    assert.ok(files[file]?.trim(), '缺少 ' + file);
  const doc = parse(files['openapi.yaml']);
  assert.equal(doc.info.version, version);
  const operations = inspect(doc, routes, parse(files['error-codes.yaml']));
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
export function sync(repo, revision, routes, dir = 'contracts') {
  assert.match(revision, /^[a-f0-9]{40}$/);
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  const files = {};
  for (const path of git('ls-tree', '-r', '--name-only', revision, '--', 'contracts/')
    .trim()
    .split('\n')) {
    const name = path.slice('contracts/'.length);
    if (name === role || managed.test(name)) files[name] = git('show', revision + ':' + path);
  }
  const { metadata } = validate(files, routes);
  assert.equal(metadata.mode, 'origin');
  if (metadata.tag) {
    assert.match(metadata.tag, /^[\w][\w.-]*$/);
    assert.equal(git('rev-parse', 'refs/tags/' + metadata.tag + '^{commit}').trim(), revision);
  }
  const old = read(dir);
  if (old[role]) {
    const previous = validate(old, routes).metadata;
    assert.equal(previous.mode, 'upstream', '禁止覆盖 origin');
    assert.equal(metadata.source, previous.source, '来源变化');
  } else assert.deepEqual(Object.keys(old), ['error-codes.yaml']);
  assert.deepEqual(
    parse(files['error-codes.yaml']),
    parse(old['error-codes.yaml']),
    '项目码冲突，请在唯一源协调'
  );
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
  validate(files, routes);
  for (const name of [...Object.keys(files).filter(n => n !== role), role]) {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path + '.tmp', files[name], { flag: 'wx' });
    renameSync(path + '.tmp', path);
  }
}
