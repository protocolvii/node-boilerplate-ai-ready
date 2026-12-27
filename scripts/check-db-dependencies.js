import { pathToFileURL } from 'node:url';
import { createPool, transaction } from '../src/lib/db/index.js';
import requirements from '../db/dependencies.js';
import { ownership } from './ownership.js';
import { assertTables } from './dbmate.js';

async function checkTable(client, name, rule) {
  const table = 'app.' + name;
  if (!rule || !Object.keys(rule.columns).length || !rule.privileges.length)
    throw new Error('缺少依赖声明 ' + table);
  const { rows } = await client.query(
    `
 SELECT attname,format_type(atttypid,atttypmod) AS type,NOT attnotnull AS nullable
 FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped`,
    [table]
  );
  for (const [column, [type, nullable]] of Object.entries(rule.columns)) {
    if (!rows.some(r => r.attname === column && r.type === type && r.nullable === nullable))
      throw new Error('依赖列缺失、类型或可空性不符 ' + table + '.' + column);
  }
  const indexes = await client.query(
    `
 SELECT pg_get_expr(indpred,indrelid) AS predicate,
 ARRAY(SELECT a.attname::text FROM unnest(indkey) WITH ORDINALITY k(num,pos)
 JOIN pg_attribute a ON a.attrelid=indrelid AND a.attnum=k.num
 WHERE pos<=indnkeyatts ORDER BY pos) AS keys
 FROM pg_index WHERE indrelid=$1::regclass AND indisunique AND indisvalid AND indimmediate AND indexprs IS NULL`,
    [table]
  );
  for (const [keys, predicate = null] of rule.unique) {
    if (
      !indexes.rows.some(
        r => r.predicate === predicate && JSON.stringify(r.keys) === JSON.stringify(keys)
      )
    )
      throw new Error('缺少唯一约束或部分索引条件不符 ' + table + ' ' + keys);
  }
  for (const privilege of rule.privileges) {
    if (
      !['SELECT', 'INSERT', 'UPDATE', 'DELETE'].includes(privilege) ||
      !(await client.query('SELECT has_table_privilege($1,$2) AS ok', [table, privilege])).rows[0]
        .ok
    )
      throw new Error('运行角色缺少权限 ' + table + ' ' + privilege);
  }
}

export async function checkDependencies(pool, policy = ownership, rules = requirements) {
  if (policy.shared && !policy.externalBaseline.length)
    process.stdout.write('未配置外部基线，需自行准备依赖表\n');
  if (!policy.external.length) {
    process.stdout.write('无 external 表，跳过依赖预检\n');
    return;
  }
  await transaction(pool, async client => {
    await client.query('SET TRANSACTION READ ONLY');
    if (!(await client.query("SELECT has_schema_privilege('app','USAGE') AS ok")).rows[0].ok)
      throw new Error('运行角色缺少 app USAGE');
    await assertTables(client, policy.external, false);
    for (const name of policy.external) await checkTable(client, name, rules[name]);
  });
  process.stdout.write('外部依赖预检通过 ' + policy.external.join(', ') + '\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (ownership.external.length && !process.env.DATABASE_URL)
    throw new Error('缺少运行角色 DATABASE_URL');
  const pool = createPool({ connectionString: process.env.DATABASE_URL });
  try {
    await checkDependencies(pool);
  } finally {
    await pool.end();
  }
}
