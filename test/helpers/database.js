import { execFileSync } from 'node:child_process';
import { createPool, transaction } from '../../src/lib/db/index.js';

import { ownership } from '../../scripts/ownership.js';

const pools = new WeakSet();
const standalone = [
  'app.authorizations_logs',
  'app.authorizations_blacklist',
  'app.authorizations',
  'app.users'
];

async function identity(client) {
  const {
    rows: [row]
  } = await client.query(
    'SELECT current_database() AS db, current_user AS role, session_user AS login'
  );
  if (row.db !== 'backend_test' || row.role !== 'backend_test' || row.login !== 'backend_test')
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

export async function resetDatabase(pool) {
  if (!pools.has(pool)) throw new Error('仅允许专用测试连接池');
  await transaction(pool, async client => {
    await identity(client);
    const { owned, external } = ownership;
    const targets = ownership.shared
      ? [...owned, ...external].map(name => 'app."' + name + '"')
      : [...standalone];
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
