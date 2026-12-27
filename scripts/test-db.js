import { prepareLocal } from './local-baseline.js';
import { checkDependencies } from './check-db-dependencies.js';
import { ownership } from './ownership.js';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs';
import { homedir, tmpdir, devNull } from 'node:os';
import { basename, join } from 'node:path';
import { createTestDatabase, resetDatabase } from '../test/helpers/database.js';
import { dbmate, dumpSchema, normalizeDump } from './dbmate.js';

const image = process.argv[2] === 'image';
const base = image ? 'node-ai-backend-image-test' : 'node-ai-backend-test';
// 项目名带仓库目录名：同机多个副本各有独立容器、卷和锁，互不串用。
const project =
  base +
  '-' +
  basename(process.cwd())
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
process.env.TEST_COMPOSE_PROJECT = project;
const lock = join(homedir(), '.' + project + '.lock');
const ci = Boolean(process.env.CI);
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
    const exists = async name =>
      (await pool.query('SELECT to_regnamespace($1) IS NOT NULL AS present', [name])).rows[0]
        .present;
    if (!ownership.shared && !reset && !(await exists('app'))) {
      const initial = '20261226182323_initialize_app_schema.sql';
      copyFileSync('db/migrations/' + initial, join(dir, initial));
      await run('migrate', { ...ownership, dir });
      assert.ok(await exists('app'));
      await run('rollback', { ...ownership, dir });
      assert.ok(!(await exists('app')));
    }
    await run('migrate');
    if (!reset) {
      await run('migrate');
      await run('status');
      const file = join(dir, 'schema.sql');
      await dumpSchema(db, file, compose('ps', '-q', 'postgres'));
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
        !['TEST_DB_HOST', 'TEST_DB_NAME', 'TEST_DB_USER'].includes(key)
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
  if (ci || image) compose('down', '-v');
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
        image ? 'test/image/smoke.js' : 'test/integration/**/*.test.js'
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
    if (started) compose('down', ...(ci || image ? ['-v'] : []));
  } finally {
    rmdirSync(lock);
    assert.equal(schema(), original, '测试改变了开发结构文件');
  }
}
