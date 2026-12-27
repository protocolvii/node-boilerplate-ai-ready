import { prepareLocal } from './local-baseline.js';
import { checkDependencies } from './check-db-dependencies.js';
import { ownership } from './ownership.js';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  readdirSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  rmdirSync
} from 'node:fs';
import { homedir, tmpdir, devNull } from 'node:os';
import { basename, join } from 'node:path';
import { createTestDatabase, resetDatabase } from '../test/helpers/database.js';
import { dbmate, dumpSchema, normalizeDump } from './dbmate.js';

const image = process.argv[2] === 'image';
const base = image
  ? 'node-ai-backend-image-test'
  : ownership.shared
    ? 'node-ai-backend-shared-test'
    : 'node-ai-backend-test';
const ephemeral = Boolean(process.env.CI) || image || ownership.shared;
// 项目名带仓库目录名：同机多个副本各有独立容器、卷和锁，互不串用。
const project =
  base +
  '-' +
  basename(process.cwd())
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
process.env.TEST_COMPOSE_PROJECT = project;
const lock = join(homedir(), '.' + project + '.lock');

const reset = process.argv[2] === 'reset';
const schema = () => readFileSync('db/schema.sql', 'utf8');
const original = schema();
const compose = (...args) =>
  execFileSync(
    'docker',
    ['compose', '-p', project, '--env-file', devNull, '-f', 'compose.test.yaml', ...args],
    { encoding: 'utf8' }
  ).trim();
let started = false;
let child;
let interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    interrupted = true;
    child?.kill(signal);
    process.exitCode = 1;
  });

async function prepare(dir) {
  const pool = await createTestDatabase();
  try {
    const db = pool.options;
    await prepareLocal(pool);
    await checkDependencies(pool);
    const run = async (command, policy) => {
      if (interrupted) throw new Error('测试已中断');
      const checked = await createTestDatabase();
      try {
        await dbmate(checked.options, command, policy);
      } finally {
        await checked.end();
      }
    };
    const container = compose('ps', '-q', 'postgres');
    const externalSnapshot = () =>
      ownership.external.length
        ? normalizeDump(
            execFileSync(
              'docker',
              [
                'exec',
                container,
                'pg_dump',
                '-U',
                db.user,
                '-d',
                db.database,
                '--strict-names',
                ...ownership.external.flatMap(name => ['-t', 'app.' + name])
              ],
              { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
            )
          )
        : '';
    const before = externalSnapshot();
    const history = async () =>
      (await pool.query('SELECT to_regclass($1) AS id', [ownership.table])).rows[0].id
        ? (await pool.query('SELECT version FROM ' + ownership.table + ' ORDER BY version')).rows
        : [];
    if (!ownership.shared && !reset && !(await history()).length) {
      const initial = readdirSync(ownership.dir)
        .filter(name => name.endsWith('.sql'))
        .sort()[0];
      copyFileSync(join(ownership.dir, initial), join(dir, initial));
      const policy = { ...ownership, dir };
      const schemas = async () =>
        (await pool.query('SELECT nspname FROM pg_namespace ORDER BY nspname')).rows;
      const empty = await schemas();
      await run('migrate', policy);
      assert.deepEqual(await history(), [{ version: initial.split('_')[0] }]);
      assert.notDeepEqual(await schemas(), empty);
      await run('rollback', policy);
      assert.deepEqual(await history(), []);
      assert.deepEqual(await schemas(), empty);
      await run('migrate', policy);
    }
    await run('migrate');
    if (!reset) {
      await run('migrate');
      await run('status');
      const file = join(dir, 'schema.sql');
      assert.equal(externalSnapshot(), before);
      await dumpSchema(db, file, container);
      if (ownership.shared) {
        const tables = Array.from(
          readFileSync(file, 'utf8').matchAll(/^CREATE TABLE app\."?(\w+)"? /gm),
          match => match[1]
        );
        assert.deepEqual(tables.sort(), [...ownership.owned].sort());
      }
      assert.equal(normalizeDump(readFileSync(file, 'utf8')), normalizeDump(original));
    }
    await resetDatabase(pool);
  } finally {
    await pool.end();
  }
}

async function main() {
  for (const key of Object.keys(process.env)) {
    if (/^(DB__|REDIS__|AUTH__|PG|COMPOSE_|DATABASE_URL$)/.test(key)) delete process.env[key];
  }
  if (
    Object.keys(process.env).some(
      key =>
        /^TEST_REDIS|^TEST_DB_|^TEST_DATABASE_URL$/.test(key) &&
        !['TEST_REDIS_IMAGE', 'TEST_DB_HOST', 'TEST_DB_NAME', 'TEST_DB_USER'].includes(key)
    ) ||
    (process.env.NODE_ENV !== undefined && process.env.NODE_ENV !== 'test')
  )
    throw new Error('禁止覆盖测试目标或环境');
  for (const [key, value] of Object.entries({
    TEST_DB_HOST: '127.0.0.1',
    TEST_DB_NAME: 'backend_test',
    TEST_DB_USER: 'backend_test'
  })) {
    if (process.env[key] !== undefined && process.env[key] !== value)
      throw new Error('测试数据库配置不符');
    process.env[key] = value;
  }
  started = true;
  if (ephemeral) compose('down', '-v');
  compose('up', '-d', '--wait', '--wait-timeout', '60');
  if (interrupted) return;
  const address = compose('port', 'postgres', '5432');
  const match = /^127\.0\.0\.1:(\d+)$/.exec(address);
  if (!match) throw new Error('测试端口映射非法');
  process.env.NODE_ENV = 'test';
  process.env.TEST_DB_PORT = match[1];
  if (!/^127\.0\.0\.1:\d+$/.test(compose('port', 'redis', '6379')))
    throw new Error('测试 Redis 端口映射非法');
  const dir = mkdtempSync(join(tmpdir(), 'backend-test-'));
  try {
    await prepare(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (!reset && !interrupted) {
    child = spawn(
      process.execPath,
      [
        '--test',
        '--test-concurrency=1',
        image
          ? 'test/image/smoke.js'
          : process.argv[2] === 'auth'
            ? 'test/integration/auth.test.js'
            : 'test/integration/**/*.test.js'
      ],
      { stdio: 'inherit' }
    );
    const [status] = await once(child, 'close');
    if (status !== 0) process.exitCode = 1;
  }
}

try {
  mkdirSync(lock);
} catch (cause) {
  throw new Error('测试库锁不可用，请确认没有其他测试任务', { cause });
}
try {
  await main();
} finally {
  try {
    if (started) compose('down', ...(ephemeral ? ['-v'] : []));
  } finally {
    rmdirSync(lock);
    assert.equal(schema(), original, '测试改变了开发结构文件');
  }
}
