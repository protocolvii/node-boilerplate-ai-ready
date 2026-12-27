import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { dbmate } from '../../scripts/dbmate.js';
import { ownership } from '../../scripts/ownership.js';
import test, { after, beforeEach } from 'node:test';
import { createTestDatabase, resetDatabase, assertResetTables } from '../helpers/database.js';
import { checkDatabase, isUniqueViolation, transaction } from '../../src/lib/db/index.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { env } from '../helpers/app.js';

const pool = await createTestDatabase();
after(() => pool.end());
await pool.query(
  'CREATE TEMP TABLE reset_fixture(id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, label text UNIQUE)'
);
beforeEach(() => resetDatabase(pool));
test('app 业务表与清表清单一致', async () => assertResetTables(pool));
const insert = async (client, label) =>
  (await client.query('INSERT INTO pg_temp.reset_fixture(label) VALUES ($1) RETURNING id', [label]))
    .rows[0].id;
const rows = async () => (await pool.query('SELECT * FROM pg_temp.reset_fixture')).rows;

test('注入连接池并检查数据库，关闭应用后外部仍持有连接池', async () => {
  const app = buildApp({ config: loadConfig(env), db: pool });
  try {
    await app.ready();
    await checkDatabase(app.db);
  } finally {
    await app.close();
  }
  await checkDatabase(pool);
});

test('事务提交后可见并释放唯一连接', async () => {
  assert.equal(await transaction(pool, client => insert(client, 'first')), 1);
  assert.equal(pool.idleCount, 1);
  assert.deepEqual(await rows(), [{ id: 1, label: 'first' }]);
});

test('下一用例清空夹具并重置序列，保留迁移记录', async () => {
  assert.deepEqual(await rows(), []);
  assert.equal(await insert(pool, 'second'), 1);
  const history = async () =>
    (await pool.query('SELECT to_regclass($1) AS id', [ownership.table])).rows[0].id
      ? (await pool.query('SELECT version FROM ' + ownership.table + ' ORDER BY version')).rows
      : null;
  const before = await history();
  await resetDatabase(pool);
  assert.deepEqual(await history(), before);
});

test('真实唯一冲突使整笔事务回滚并释放连接', async () => {
  await assert.rejects(
    transaction(pool, async client => {
      await insert(client, 'dup');
      await insert(client, 'dup');
    }),
    isUniqueViolation
  );
  assert.equal(pool.idleCount, 1);
  assert.deepEqual(await rows(), []);
});

test('拒绝错误环境、库名、账号、主机及非容器端口', async () => {
  for (const [key, value] of Object.entries({
    NODE_ENV: 'development',
    TEST_DB_NAME: 'backend_dev',
    TEST_DB_USER: 'backend_dev',
    TEST_DB_HOST: 'localhost',
    TEST_DB_PORT: '0'
  })) {
    await assert.rejects(createTestDatabase({ ...process.env, [key]: value }), /配置不符|端口不符/);
  }
  await assert.rejects(resetDatabase({}), /专用测试连接池/);
});

test('清表前重新校验实际角色，拒绝后数据仍存在', async () => {
  await insert(pool, 'guard');
  await pool.query('SET ROLE pg_monitor');
  try {
    await assert.rejects(resetDatabase(pool), /身份不符/);
  } finally {
    await pool.query('RESET ROLE');
  }
  assert.equal((await rows()).length, 1);
});

test('同一测试项目拒绝并行重置', () => {
  const result = spawnSync(process.execPath, ['scripts/test-db.js', 'reset'], {
    encoding: 'utf8',
    timeout: 5000
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /测试库锁不可用/);
});

test('迁移与清表保留未声明外部数据、其他服务历史和继承子表', async t => {
  const prefix = 'app.guard_' + randomBytes(6).toString('hex');
  const names = [prefix, prefix + '_external', prefix + '_schema_migrations'];
  const parent = ownership.shared ? [...ownership.owned, ...ownership.external][0] : 'users';
  if (parent) {
    const child = prefix + '_child';
    await pool.query('CREATE TABLE ' + child + ' () INHERITS (app."' + parent + '")');
    t.after(() => pool.query('DROP TABLE ' + child));
    names.push(child);
  }
  for (const name of names.slice(0, 3)) {
    await pool.query('CREATE TABLE ' + name + ' (version text)');
    t.after(() => pool.query('DROP TABLE ' + name));
    await pool.query('INSERT INTO ' + name + " VALUES ('keep')");
  }
  const state = async () =>
    Promise.all(
      names.map(
        async name =>
          (
            await pool.query(
              'SELECT pg_relation_filenode($1) AS file, (SELECT jsonb_agg(r) FROM ' +
                name +
                ' r) AS data',
              [name]
            )
          ).rows
      )
    );
  const before = await state();
  await dbmate(pool.options, 'migrate');
  await resetDatabase(pool);
  assert.deepEqual(await state(), before);
});
