import { resolve, delimiter } from 'node:path';
import { spawnSync } from 'node:child_process';
import { devNull } from 'node:os';

import { readdirSync, writeFileSync, openSync, closeSync } from 'node:fs';
import { Client } from 'pg';
import { ownership } from './ownership.js';

function localUrl(config) {
  const { host, user, password, port, database } = config;
  const url = new URL('postgres://127.0.0.1');
  url.hostname = host;
  url.username = user;
  url.password = password;
  url.port = port;
  url.pathname = '/' + encodeURIComponent(database);
  url.search = 'sslmode=disable';
  return url.href;
}

function invoke(config, policy, args, extra = {}) {
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    DATABASE_URL: typeof config === 'string' ? config : localUrl(config),
    ...extra
  };
  const version = spawnSync('dbmate', ['--version'], { encoding: 'utf8', env });
  if (version.stdout?.trim() !== 'dbmate version 2.39.0') throw new Error('请安装 dbmate 2.39.0');
  const result = spawnSync(
    'dbmate',
    [
      '--env-file',
      devNull,
      '--migrations-dir',
      policy.dir,
      '--migrations-table',
      policy.table,
      ...args
    ],
    { env, encoding: 'utf8' }
  );
  if (result.status !== 0) throw new Error('dbmate 执行失败，请检查连接、迁移和导出工具');
  process.stdout.write(result.stdout);
  return result.stdout;
}

export function dumpEnv(db, container) {
  return {
    PATH: resolve('scripts/postgres') + delimiter + process.env.PATH,
    DUMP_CONTAINER: container,
    DUMP_PORT: String(db.port),
    DUMP_USER: db.user,
    DUMP_DB: db.database
  };
}

export function normalizeDump(sql) {
  // pg_dump 每次生成随机的 psql 限制键。
  return sql.replace(/^(\\(?:un)?restrict) [a-zA-Z0-9]+$/gm, '$1');
}

export function newMigration(db, name) {
  if (!/^[a-z][a-z0-9_]*$/.test(name ?? '')) throw new Error('请指定小写迁移名');
  invoke(db, ownership, ['new', name]);
}

async function roleTables(client, policy) {
  const { rows } = await client.query(
    `
 SELECT relname FROM pg_class WHERE relnamespace='app'::regnamespace
 AND relowner=current_user::regrole AND relkind IN ('r','p','v','m','f')
 AND NOT (relname=ANY($1::text[]))`,
    [
      [
        ...policy.owned,
        policy.service + '_schema_migrations',
        policy.service + '_external_baseline'
      ]
    ]
  );
  return rows.map(row => row.relname);
}

export async function dbmate(db, command, policy = ownership) {
  const status = command === 'status';
  if (!['status', 'migrate', 'rollback'].includes(command)) throw new Error('未知迁移操作');
  const run = () =>
    invoke(db, policy, [
      '--no-dump-schema',
      '--migration-lock',
      command,
      '--strict',
      ...(status ? ['--exit-code'] : [])
    ]);
  if (!policy.shared) return run();
  const client = new Client(db);
  await client.connect();
  try {
    if (!(await client.query("SELECT to_regnamespace('app') AS id")).rows[0].id)
      throw new Error('共享库缺少 app schema');
    const release = typeof db === 'string';
    if (release) {
      const conflict = await client.query(
        `
        SELECT relname FROM pg_class WHERE relnamespace='app'::regnamespace
        AND relname=ANY($1::text[]) AND relowner<>current_user::regrole`,
        [[...policy.owned, policy.service + '_schema_migrations']]
      );
      if (conflict.rowCount)
        throw new Error(
          '同名对象不属于迁移角色 ' + conflict.rows.map(row => row.relname).join(', ')
        );
    }
    const before = release ? [] : await roleTables(client, policy);
    if (readdirSync(policy.dir).every(file => file === '.gitkeep')) {
      const exists = (await client.query('SELECT to_regclass($1) AS id', [policy.table])).rows[0]
        .id;
      if (exists && (await client.query('SELECT 1 FROM ' + policy.table + ' LIMIT 1')).rowCount)
        throw new Error('迁移目录为空但已有迁移记录');
      if (command === 'rollback') throw new Error('无迁移可回退');
      process.stdout.write('共享迁移目录为空，Pending: 0\n');
    } else run();
    if (command !== 'rollback') await assertTables(client, policy.owned);
    const unexpected = (await roleTables(client, policy)).filter(name => !before.includes(name));
    if (unexpected.length) throw new Error('迁移角色存在未声明的表或视图 ' + unexpected.join(', '));
  } finally {
    await client.end();
  }
}

export async function assertTables(client, names, checkTypes = true) {
  if (!names.length) return;
  const { rows } = await client.query(
    `
 SELECT name FROM unnest($1::text[]) name
 LEFT JOIN pg_class c ON c.relname=name AND c.relnamespace=to_regnamespace('app')
 WHERE c.relkind IS DISTINCT FROM 'r' OR c.relispartition OR $2 AND EXISTS (
 SELECT 1 FROM pg_attribute a JOIN pg_type t ON t.oid=a.atttypid
 WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
 AND t.typnamespace <> 'pg_catalog'::regnamespace)`,
    [names, checkTypes]
  );
  if (rows.length)
    throw new Error('缺表或非普通表、分区、自定义类型不受支持 ' + rows.map(r => r.name).join(', '));
}

export async function dumpSchema(db, file, container, policy = ownership) {
  const extra = dumpEnv(db, container);
  if (!policy.shared) return invoke(db, policy, ['--schema-file', file, 'dump'], extra);
  if (!policy.owned.length) return writeFileSync(file, '-- No owned tables.\n');
  const client = new Client(db);
  await client.connect();
  try {
    await assertTables(client, policy.owned);
  } finally {
    await client.end();
  }
  const fd = openSync(file, 'w');
  try {
    const result = spawnSync(
      resolve('scripts/postgres/pg_dump'),
      [
        '--schema-only',
        '--no-owner',
        '--no-privileges',
        '--strict-names',
        ...policy.owned.flatMap(name => ['-t', 'app.' + name]),
        'postgres://127.0.0.1:' + db.port + '/' + encodeURIComponent(db.database)
      ],
      { env: { HOME: process.env.HOME, ...extra }, stdio: ['ignore', fd, 'inherit'] }
    );
    if (result.status !== 0) throw new Error('自有表导出失败');
  } finally {
    closeSync(fd);
  }
}
