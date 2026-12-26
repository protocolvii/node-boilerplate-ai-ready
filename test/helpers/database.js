import { execFileSync } from 'node:child_process';
import { createPool, transaction } from '../../src/lib/db/index.js';

const pools = new WeakSet();
const tables = [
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
  const address = execFileSync(
    'docker',
    [
      'compose',
      '-p',
      env.TEST_COMPOSE_PROJECT === 'node-ai-backend-image-test'
        ? 'node-ai-backend-image-test'
        : 'node-ai-backend-test',
      '-f',
      'compose.test.yaml',
      '--env-file',
      '/dev/null',
      'port',
      'postgres',
      '5432'
    ],
    { encoding: 'utf8' }
  ).trim();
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
    const targets = [...tables];
    const {
      rows: [{ fixture }]
    } = await client.query("SELECT to_regclass('pg_temp.reset_fixture') AS fixture");
    if (fixture) targets.push('pg_temp.reset_fixture');
    if (targets.length) await client.query('TRUNCATE ' + targets.join(', ') + ' RESTART IDENTITY');
  });
}
