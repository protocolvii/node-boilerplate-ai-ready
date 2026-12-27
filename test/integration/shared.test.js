import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { createTestDatabase } from '../helpers/database.js';
import { createPool } from '../../src/lib/db/index.js';
import { validateOwnership } from '../../scripts/ownership.js';
import { dbmate, dumpSchema } from '../../scripts/dbmate.js';
import { prepareLocal } from '../../scripts/local-baseline.js';
import { checkDependencies } from '../../scripts/check-db-dependencies.js';

test('共享库基线、严格迁移、白名单快照与运行角色预检', async t => {
  const admin = await createTestDatabase();
  const database = 'fixture_' + randomBytes(8).toString('hex');
  const root = mkdtempSync(join(tmpdir(), 'shared-'));
  t.after(async () => {
    rmSync(root, { recursive: true, force: true });
    await admin.end();
  });
  await admin.query('CREATE DATABASE ' + database);
  const db = { ...admin.options, database, password: 'test_only' };
  const pool = createPool(db);
  try {
    const container = execFileSync(
      'docker',
      [
        'compose',
        '-p',
        process.env.TEST_COMPOSE_PROJECT,
        '-f',
        'compose.test.yaml',
        '--env-file',
        '/dev/null',
        'ps',
        '-q',
        'postgres'
      ],
      { encoding: 'utf8' }
    ).trim();
    const baseline = 'db/external/users.sql';
    const policy = validateOwnership({
      mode: 'shared',
      service: 'device',
      owned: ['device'],
      external: ['users'],
      externalBaseline: [baseline]
    });
    policy.dir = join(root, policy.dir);
    mkdirSync(policy.dir, { recursive: true });
    mkdirSync(join(root, 'db/external'));
    writeFileSync(
      join(root, baseline),
      `CREATE TABLE app.users(id integer PRIMARY KEY, username text NOT NULL,is_del smallint NOT NULL,extra text);
 CREATE UNIQUE INDEX any_name ON app.users(username) WHERE is_del=0;
 CREATE INDEX extra ON app.users(extra);
 INSERT INTO app.users VALUES(1,'a',0,null);`
    );
    const migrate = () => dbmate(db, 'migrate', policy);
    const prepare = () => prepareLocal(pool, policy, root);
    await assert.rejects(migrate, /缺少 app/);
    await pool.query(
      "CREATE TABLE public.schema_migrations(version text PRIMARY KEY); INSERT INTO public.schema_migrations VALUES('20261227121212')"
    );
    await prepare();
    await prepare();
    const file = join(root, 'out.sql');
    const empty = { ...policy, owned: [] };
    await dbmate(db, 'migrate', empty);
    await dbmate(db, 'status', empty);
    await dumpSchema(db, file, container, empty);
    assert.equal(readFileSync(file, 'utf8'), '-- No owned tables.\n');
    const external = async () =>
      (
        await pool.query(
          "SELECT attname,atttypid,attnotnull FROM pg_attribute WHERE attrelid='app.users'::regclass ORDER BY attnum"
        )
      ).rows;
    const before = await external();
    writeFileSync(
      join(policy.dir, '20261227121212_create_device.sql'),
      `-- migrate:up
CREATE TABLE app.device(id integer PRIMARY KEY);
-- migrate:down
DROP TABLE app.device;`
    );
    await migrate();
    await migrate();
    await dbmate(db, 'status', policy);
    assert.deepEqual(await external(), before);
    assert.equal((await pool.query('SELECT username FROM app.users')).rows[0].username, 'a');
    for (const table of [policy.table, 'public.schema_migrations'])
      assert.deepEqual((await pool.query('SELECT version FROM ' + table)).rows, [
        { version: '20261227121212' }
      ]);
    await dumpSchema(db, file, container, policy);
    const sql = readFileSync(file, 'utf8');
    assert.match(sql, /CREATE TABLE app.device /);
    assert.doesNotMatch(sql, /users|baseline|schema_migrations|INSERT INTO/);
    const users = {
      columns: { id: ['integer', false], username: ['text', false], is_del: ['smallint', false] },
      unique: [[['id']], [['username'], '(is_del = 0)']],
      privileges: ['SELECT']
    };
    const check = (changes = {}) =>
      checkDependencies(pool, policy, { users: { ...users, ...changes } });
    await check();
    for (const columns of [
      { missing: ['text', true] },
      { id: ['bigint', false] },
      { username: ['text', true] }
    ])
      await assert.rejects(check({ columns }), /依赖列/);
    await assert.rejects(check({ unique: [[['username'], '(is_del = 1)']] }), /唯一/);
    await pool.query('GRANT USAGE ON SCHEMA app TO pg_monitor; SET ROLE pg_monitor');
    try {
      await assert.rejects(check(), /权限/);
    } finally {
      await pool.query('RESET ROLE');
    }
    writeFileSync(join(root, baseline), 'SELECT 1');
    await assert.rejects(prepare, /本地卷不一致/);
    await dbmate(db, 'rollback', policy);
    assert.equal((await pool.query("SELECT to_regclass('app.device') AS id")).rows[0].id, null);
    assert.deepEqual(await external(), before);
    await pool.query('ALTER TABLE app.users OWNER TO pg_monitor');
    writeFileSync(
      join(root, 'db/ownership.js'),
      `export const mode='shared',service='device',owned=['device'],external=['users'],externalBaseline=['db/external/absent.sql'];`
    );
    const release = () =>
      spawnSync(process.execPath, [resolve('scripts/release-db.js')], {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          DATABASE_URL: `postgres://backend_test:test_only@127.0.0.1:${db.port}/${database}?sslmode=disable`
        }
      });
    const result = release();
    assert.equal(result.status, 0, result.stderr);
    await pool.query('CREATE TABLE app.undeclared(id integer)');
    assert.match(release().stderr, /未声明/);
    await pool.query('ALTER TABLE app.device OWNER TO pg_monitor');
    assert.match(release().stderr, /同名对象/);
  } finally {
    await pool.end();
    await admin.query('DROP DATABASE ' + database);
  }
});
