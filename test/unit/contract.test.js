import { parse } from '../../scripts/contract/parse.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { stringify } from 'yaml';
import { execFileSync } from 'node:child_process';
import {
  symlinkSync,
  renameSync,
  copyFileSync,
  cpSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  unlinkSync,
  mkdirSync
} from 'node:fs';
import { temporary } from '../helpers/logging.js';
import { baseline, inventory } from '../../scripts/contract/routes.js';
import { inspect } from '../../scripts/contract/openapi.js';
import { load, sync } from '../../scripts/contract/files.js';

// 示例只覆盖内置操作，未接入契约的项目可以独立新增其他业务路由。
const actual = await inventory();
const routes = new Map(Object.keys(baseline).map(id => [id, actual.get(id)]));
routes.ignored = actual.ignored;
const env = { ...process.env };
delete env.CONTRACT_BASE;
delete env.MIGRATIONS_BASE;
const read = file => parse(readFileSync(file, 'utf8'));
const fixture = 'test/fixtures/origin';
const project = read('contracts/error-codes.yaml');
const document = () => read(fixture + '/openapi.yaml');
function setup(dir) {
  mkdirSync(dir);
  copyFileSync('contracts/error-codes.yaml', dir + '/error-codes.yaml');
}

test('角色缺省、缺件、冻结依据与重复键', async t => {
  const dir = (await temporary(t)) + '/contracts';
  setup(dir);
  assert.equal(load(routes, dir), null);
  assert.throws(() => parse('{"x":[{"a":1,"a":2}]}'), /重复键/);
  cpSync(fixture, dir, { recursive: true });
  assert.equal(load(routes, dir).metadata.status, 'draft');
  const file = dir + '/CONTRACT.yaml';
  const role = read(file);
  writeFileSync(file, JSON.stringify({ ...role, status: 'frozen' }));
  assert.throws(() => load(routes, dir));
  writeFileSync(
    file,
    JSON.stringify({ ...role, status: 'frozen', scope: [...routes.keys()], tag: 'v1' })
  );
  assert.equal(load(routes, dir).metadata.status, 'frozen');
  unlinkSync(dir + '/openapi.yaml');
  assert.throws(() => load(routes, dir), /缺少 openapi/);
});

test('锁定 Git 快照，拒绝项目码冲突、内容及来源漂移', async t => {
  const root = await temporary(t);
  const dir = root + '/consumer';
  setup(dir);
  const origin = root + '/contracts';
  setup(origin);
  cpSync(fixture, origin, { recursive: true });
  writeFileSync(origin + '/CONTRACT.yaml', stringify(read(fixture + '/CONTRACT.yaml')));
  writeFileSync(origin + '/openapi.yaml', stringify(document()));
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  git('init', '-q');
  function publish() {
    git('add', 'contracts');
    git(
      '-c',
      'user.name=fixture',
      '-c',
      'user.email=fixture@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      '契约草稿'
    );
    return git('rev-parse', 'HEAD');
  }
  const commit = publish();
  writeFileSync(
    dir + '/error-codes.yaml',
    stringify({ ...project, LOCAL: { errcode: 101111, http: 400, message: '本地' } })
  );
  assert.throws(() => sync(root, commit, dir), /项目码冲突/);
  copyFileSync('contracts/error-codes.yaml', dir + '/error-codes.yaml');
  sync(root, commit, dir);
  assert.equal(load(routes, dir).metadata.commit, commit);
  for (const name of ['CONTRACT.yaml', 'examples/auth.md', 'openapi.yaml']) {
    const file = dir + '/' + name;
    const text = readFileSync(file, 'utf8');
    if (name === 'CONTRACT.yaml')
      writeFileSync(file, JSON.stringify({ ...read(file), source: 'other' }));
    else appendFileSync(file, ' ');
    assert.throws(() => load(routes, dir), /漂移/);
    writeFileSync(file, text);
  }
  const next = { ...project, EXTRA: { errcode: 101111, http: 400, message: '新增' } };
  const doc = document();
  doc.paths['/extra'] = {
    get: { ...structuredClone(doc.paths['/user'].get), operationId: 'extra' }
  };
  writeFileSync(origin + '/openapi.yaml', stringify(doc));
  const consumer = root + '/app';
  mkdirSync(consumer);
  cpSync(dir, consumer + '/contracts', { recursive: true });
  const run = (...args) =>
    execFileSync(process.execPath, [process.cwd() + '/scripts/contract.js', ...args], {
      cwd: consumer,
      env,
      stdio: 'pipe'
    });
  writeFileSync(origin + '/error-codes.yaml', stringify(next));
  const revision = publish();
  const target = consumer + '/contracts';
  writeFileSync(target + '/README.md', '本地说明');
  let moves = 0;
  assert.throws(
    () =>
      sync(root, revision, target, (from, to) => {
        if (++moves === 2) throw new Error('目录切换失败');
        renameSync(from, to);
      }),
    /目录切换失败/
  );
  assert.equal(moves, 3);
  assert.equal(load(routes, target).metadata.commit, commit);
  assert.deepEqual(read(target + '/error-codes.yaml'), project);
  run('sync', root, revision);
  assert.equal(readFileSync(target + '/README.md', 'utf8'), '本地说明');
  assert.deepEqual(read(consumer + '/contracts/error-codes.yaml'), next);
  assert.throws(() => run('check'), /本地缺少实现 extra/);
  for (const [table, reason] of [
    [project, /删除 EXTRA/],
    [{ ...next, EXTRA: { ...next.EXTRA, message: '修改' } }, /改义或改号 EXTRA/],
    [{ ...next, EXTRA: { ...next.EXTRA, errcode: 101112 } }, /改义或改号 EXTRA/],
    [{ ...next, OTHER: { ...next.EXTRA } }, /号码重复 101111/],
    [{ ...next, OTHER: { ...next.EXTRA, errcode: 100403 } }, /号码重复 100403/]
  ]) {
    writeFileSync(origin + '/error-codes.yaml', stringify(table));
    const bad = publish();
    assert.throws(() => sync(root, bad, consumer + '/contracts'), reason);
    assert.equal(load(null, consumer + '/contracts').metadata.commit, revision);
  }
  writeFileSync(origin + '/error-codes.yaml', stringify(next));
  doc.paths['/extra'].get.responses = {};
  writeFileSync(origin + '/openapi.yaml', stringify(doc));
  const malformed = publish();
  assert.throws(() => sync(root, malformed, consumer + '/contracts'), /extra/);
});

test('双向覆盖、权限、参数、状态和错误码漂移均被拒绝', () => {
  const extra = new Map(routes).set('extra', { key: 'GET /extra' });
  assert.throws(() => inspect(document(), extra, project), /契约缺少路由 extra/);
  for (const mutate of [
    d => delete d.paths['/user'],
    d => (d.paths['/extra'] = { get: { operationId: 'extra' } }),
    d => (d.paths['/user'].post = d.paths['/user'].get),
    d => (d.paths['/user'].get.operationId = 'login'),
    d => (d.paths['/user'].get.security = []),
    d => (d.paths['/authorizations/{auth_uuid}'].parameters[0].required = false),
    d => (d.paths['/user'].get.responses[201] = d.paths['/user'].get.responses[200]),
    d => (d.paths['/user/password'].put.responses[204].content = {}),
    d =>
      (d.components.responses.Error401.content['application/json'].schema.properties.errcode.const =
        100401),
    d =>
      d.components.responses.Error400login.content[
        'application/json'
      ].schema.properties.errcode.enum.push(999999),
    d => (d.components.schemas.Login.properties.username = { $ref: '#/components/schemas/Missing' })
  ]) {
    const doc = document();
    mutate(doc);
    assert.throws(() => inspect(doc, routes, project), String(mutate));
  }
});

test('组合及自引用按 2020-12 校验，错误给出字段路径，不转换输入', () => {
  const doc = document();
  const ref = { $ref: '#/components/schemas/Node' };
  doc.components.schemas.Node = {
    type: 'object',
    properties: {
      next: { anyOf: [ref, { type: 'null' }] },
      value: { type: 'integer', default: 1 }
    },
    required: ['value']
  };
  doc.paths['/authorizations'].post.requestBody.content['application/json'].schema = {
    oneOf: [ref, { $ref: '#/components/schemas/Login' }]
  };
  const ops = inspect(doc, routes, project);
  const check = ops.get('login').request;
  check({ value: 1, next: { value: 2, next: null } });
  const invalid = { value: 1, next: { value: '2' } };
  assert.throws(() => check(invalid), /next\/value/);
  assert.equal(invalid.next.value, '2');
  assert.throws(() => check({}));
  assert.throws(() => ops.get('current').responses.get(200)({ id: 1 }), /username/);
});

test('初始化 origin 草稿保留项目码与来源，拒绝覆盖已有文件', async t => {
  const cwd = await temporary(t);
  const dir = cwd + '/contracts';
  setup(dir);
  const codes = stringify({
    ...project,
    CUSTOM: { errcode: 101111, http: 400, message: '自定义' }
  });
  writeFileSync(dir + '/error-codes.yaml', codes);
  const run = (...args) =>
    execFileSync(process.execPath, [process.cwd() + '/scripts/' + args[0], ...args.slice(1)], {
      cwd,
      env,
      encoding: 'utf8',
      stdio: 'pipe'
    });
  const init = () => run('contract/init.js');
  writeFileSync(dir + '/openapi.yaml', '已有草稿');
  assert.throws(init, /拒绝覆盖/);
  assert.equal(readFileSync(dir + '/openapi.yaml', 'utf8'), '已有草稿');
  unlinkSync(dir + '/openapi.yaml');
  assert.match(init(), /source.*contract:inspect.*contract:check.*test:contract/s);
  assert.equal(readFileSync(dir + '/error-codes.yaml', 'utf8'), codes);
  const { metadata, doc } = load(routes, dir);
  assert.equal(metadata.mode, 'origin');
  assert.equal(metadata.status, 'draft');
  assert.equal(metadata.version, doc.info.version);
  const check = () => run('contract.js', 'check');
  if (actual.size === routes.size) assert.match(check(), /草稿预检/);
  else assert.throws(check, /契约缺少路由/);
  const role = dir + '/CONTRACT.yaml';
  const original = stringify({ ...metadata, source: 'business' });
  writeFileSync(role, original);
  assert.throws(init, /已存在 CONTRACT.yaml/);
  assert.equal(readFileSync(role, 'utf8'), original);
});

test('后端自有端点（contract:false）与健康探针不进契约，契约里写了也跳过', () => {
  const doc = document();
  doc.paths['/hello'] = {
    get: {
      operationId: 'hello',
      security: [],
      responses: { 200: { description: 'ok' } }
    }
  };
  doc.paths['/health/ready'] = {
    get: { operationId: 'ready', security: [], responses: { 200: { description: 'ok' } } }
  };
  assert.doesNotThrow(() => inspect(doc, routes, project));
  assert.ok(routes.ignored.has('GET /hello'));
  assert.ok(routes.ignored.has('GET /health/ready'));
});

test('隔离项目新增业务域无需修改内置草稿，接入后全量对照', async t => {
  const cwd = await temporary(t);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: 'pipe' });
  for (const file of [
    '.agents',
    '.env.example',
    'build',
    'process.prod.json',
    'compose.yaml',
    'compose.test.yaml',
    '.gitignore',
    '.prettierignore',
    '.prettierrc',
    'AGENTS.md',
    'README.md',
    'DECISIONS.md',
    'package.json',
    'eslint.config.js',
    'docs',
    'scripts',
    'db',
    'src',
    'test',
    'contracts/README.md',
    'contracts/error-codes.yaml'
  ]) {
    cpSync(file, cwd + '/' + file, { recursive: true });
  }
  symlinkSync(process.cwd() + '/node_modules', cwd + '/node_modules', 'dir');
  const migrations = () => run(process.execPath, 'scripts/check-migrations.js');
  assert.throws(migrations, /首次 Git 提交.*MIGRATIONS_BASE/);
  run('git', 'init', '-q');
  assert.throws(migrations, /首次 Git 提交.*MIGRATIONS_BASE/);
  run('git', 'add', 'db');
  run(
    'git',
    '-c',
    'user.name=fixture',
    '-c',
    'user.email=fixture@example.invalid',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    '初始迁移'
  );
  const entry = cwd + '/src/routes/index.js';
  const route = cwd + '/src/routes/fixtureDevices.js';
  cpSync('src/api/hello', cwd + '/src/api/fixtureDevices', { recursive: true });
  const source = readFileSync('src/routes/hello.js', 'utf8')
    .replaceAll('../api/hello/', '../api/fixtureDevices/')
    .replace('registerHelloRoutes', 'registerDeviceRoutes')
    .replace("'/hello'", "'/fixture-devices'")
    .replace("'hello'", "'listFixtureDevices'");
  writeFileSync(route, source.replace(', contract: false', ''));
  writeFileSync(
    entry,
    "import { registerDeviceRoutes } from './fixtureDevices.js';\n" +
      readFileSync(entry, 'utf8').replace(
        '  registerHelloRoutes(app);',
        '  registerHelloRoutes(app);\n  registerDeviceRoutes(app);'
      )
  );
  run('node_modules/.bin/prettier', '--write', 'src/routes');
  run('npm', 'run', 'check');
  run(
    process.execPath,
    '--test',
    '--test-name-pattern=初始化 origin|双向覆盖|角色缺省',
    'test/unit/contract.test.js'
  );
  run(process.execPath, 'scripts/contract/init.js');
  const check = () => run(process.execPath, 'scripts/contract.js', 'check');
  assert.throws(check, /契约缺少路由/);
  writeFileSync(route, source);
  assert.throws(check, /fixture-devices 禁止 contract:false/);
});

test('任意路径参数、重复查询、必填头与可选字段按契约校验', async () => {
  const { checkParameters } = await import('../helpers/contract.js');
  const doc = document();
  doc.paths['/teams/{team}/items/{item_id}'] = {
    get: {
      ...structuredClone(doc.paths['/user'].get),
      operationId: 'readItem',
      parameters: [
        { in: 'path', name: 'team', required: true, schema: { type: 'string', const: 'a b' } },
        { in: 'path', name: 'item_id', required: true, schema: { type: 'integer', minimum: 1 } },
        {
          in: 'query',
          name: 'tag',
          required: true,
          schema: { type: 'array', items: { type: 'integer' } }
        },
        { in: 'query', name: 'active', schema: { type: 'boolean' } },
        {
          in: 'header',
          name: 'x-region',
          required: true,
          schema: { type: 'string', enum: ['east'] }
        }
      ]
    }
  };
  const ops = inspect(doc, null, project);
  const input = { url: '/teams/a%20b/items/2?tag=1&tag=2', headers: { 'X-Region': 'east' } };
  const check = overrides => checkParameters(ops, { ...input, ...overrides });
  assert.equal(check().key, 'GET /teams/{team}/items/{item_id}');
  check({ query: { active: true } });
  for (const changes of [
    { headers: {} },
    { headers: { 'x-region': 'west' } },
    { query: { active: 'x' } },
    { query: { tag: 'x' } },
    { url: '/teams/a%20b/items/2' },
    { url: '/teams/b/items/2?tag=1' },
    { url: '/teams/a%20b/items/0?tag=1' }
  ])
    assert.throws(() => check(changes));
});
