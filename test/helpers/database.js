import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPool, transaction } from '../../src/lib/db/index.js';

import { randomBytes } from 'node:crypto';
import { dbmate } from '../../scripts/dbmate.js';
import { ownership, validateOwnership } from '../../scripts/ownership.js';

const pools = new WeakSet();
const fixtures = new WeakMap();
const standalone = [
  'app.authorizations_logs',
  'app.authorizations_blacklist',
  'app.authorizations',
  'app.users'
];

async function identity(client, database = 'backend_test') {
  const {
    rows: [row]
  } = await client.query(
    'SELECT current_database() AS db, current_user AS role, session_user AS login'
  );
  if (row.db !== database || row.role !== 'backend_test' || row.login !== 'backend_test')
    throw new Error('测试数据库身份不符');
}

export function testComposePort(service, target, env = process.env) {
  return execFileSync(
    'docker',
    [
      'compose',
      '-p',
      env.TEST_COMPOSE_PROJECT ?? 'node-ai-backend-test',
      '-f',
      'compose.test.yaml',
      '--env-file',
      '/dev/null',
      'port',
      service,
      target
    ],
    { encoding: 'utf8' }
  ).trim();
}

// 容器重启后动态映射端口会变，调用方每次连接前现查，不缓存。
export function testRedisPort(env = process.env) {
  const address = /^127\.0\.0\.1:(\d+)$/.exec(testComposePort('redis', '6379', env));
  if (!address) throw new Error('测试 Redis 端口映射非法');
  return Number(address[1]);
}

export async function createTestDatabase(env = process.env, max = 1) {
  const { TEST_DB_PORT: port } = env;
  if (
    env.NODE_ENV !== 'test' ||
    env.TEST_DB_HOST !== '127.0.0.1' ||
    env.TEST_DB_NAME !== 'backend_test' ||
    env.TEST_DB_USER !== 'backend_test' ||
    !/^\d{1,5}$/.test(port)
  )
    throw new Error('测试数据库配置不符');
  const address = testComposePort('postgres', '5432', env);
  if (address !== '127.0.0.1:' + port) throw new Error('测试容器端口不符');
  const pool = createPool({
    host: '127.0.0.1',
    port: Number(port),
    database: 'backend_test',
    user: 'backend_test',
    password: 'test_only',
    ssl: false,
    max
  });
  try {
    await identity(pool);
    pools.add(pool);
    return pool;
  } catch (error) {
    await pool.end();
    throw error;
  }
}

// 引用方在前。环内没有先后关系，仍由同一条 TRUNCATE 处理。
async function orderTargets(client, targets) {
  const { rows } = await client.query(
    `
    WITH targets AS (SELECT name, name::regclass AS id FROM unnest($1::text[]) name)
    SELECT child.name AS child, parent.name AS parent
    FROM pg_constraint fk
    JOIN targets child ON child.id=fk.conrelid
    JOIN targets parent ON parent.id=fk.confrelid
    WHERE fk.contype='f'`,
    [targets]
  );
  const seen = new Set();
  const ordered = [];
  function visit(name) {
    if (seen.has(name)) return;
    seen.add(name);
    for (const edge of rows) if (edge.parent === name) visit(edge.child);
    ordered.push(name);
  }
  targets.forEach(visit);
  return ordered;
}

export async function assertResetTables(pool) {
  const policy = fixtures.get(pool)?.policy ?? ownership;
  const excluded = policy.shared
    ? [policy.table, 'app.' + policy.service + '_external_baseline']
    : [];
  const { rows } = await pool.query(
    "SELECT 'app.' || tablename AS name FROM pg_tables WHERE schemaname='app'"
  );
  const actual = rows.map(row => row.name).filter(name => !excluded.includes(name));
  const expected = policy.shared
    ? [...policy.owned, ...policy.external].map(name => 'app.' + name)
    : standalone;
  assert.deepEqual(new Set(actual), new Set(expected), 'app 业务表与测试清表清单不一致');
}

export async function resetDatabase(pool) {
  if (!pools.has(pool)) throw new Error('仅允许专用测试连接池');
  await transaction(pool, async client => {
    const { database, policy = ownership } = fixtures.get(pool) ?? {};
    await identity(client, database);
    const { owned, external } = policy;
    let targets = policy.shared
      ? [...owned, ...external].map(name => 'app."' + name + '"')
      : [...standalone];
    if (policy.shared && targets.length > 1) targets = await orderTargets(client, targets);
    const {
      rows: [{ fixture }]
    } = await client.query("SELECT to_regclass('pg_temp.reset_fixture') AS fixture");
    if (fixture) targets.push('pg_temp.reset_fixture');
    // ONLY 逐项限定范围，未列出的外键引用由 PostgreSQL 拒绝。
    if (targets.length)
      await client.query(
        'TRUNCATE ' + targets.map(table => 'ONLY ' + table).join(', ') + ' RESTART IDENTITY'
      );
  });
}

export async function temporaryDatabase(policy, cleanup, max = 1) {
  const admin = await createTestDatabase();
  const database = 'fixture_' + randomBytes(8).toString('hex');
  try {
    await admin.query('CREATE DATABASE ' + database);
  } catch (error) {
    await admin.end();
    throw error;
  }
  const pool = createPool({ ...admin.options, password: 'test_only', database, max });
  cleanup(async () => {
    await pool.end();
    try {
      await admin.query('DROP DATABASE ' + database);
    } finally {
      await admin.end();
    }
  });
  await identity(pool, database);
  fixtures.set(pool, { database, policy: validateOwnership(policy) });
  pools.add(pool);
  return pool;
}

export async function authDatabase(cleanup) {
  if (!ownership.shared) {
    const pool = await createTestDatabase(process.env, 8);
    cleanup(() => pool.end());
    return pool;
  }
  const policy = validateOwnership({ mode: 'standalone', service: 'backend', owned: [] });
  const pool = await temporaryDatabase(policy, cleanup, 8);
  await dbmate(pool.options, 'migrate', policy);
  return pool;
}
