import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transaction } from '../src/lib/db/index.js';
import { ownership } from './ownership.js';

// 仅供已核对 Compose 回环映射的开发和测试入口调用。
export async function prepareLocal(pool, policy = ownership, root = '.') {
  if (!policy.shared) return;
  const db = pool.options;
  if (db.host !== '127.0.0.1' || process.env.NODE_ENV === 'production')
    throw new Error('仅允许本地基线');
  const compose =
    process.env.NODE_ENV === 'test'
      ? [
          '-p',
          process.env.TEST_COMPOSE_PROJECT,
          '--env-file',
          '/dev/null',
          '-f',
          'compose.test.yaml'
        ]
      : ['--env-file', '.env.local', '-f', 'compose.yaml'];
  const address = execFileSync('docker', ['compose', ...compose, 'port', 'postgres', '5432'], {
    encoding: 'utf8'
  }).trim();
  if (address !== '127.0.0.1:' + db.port) throw new Error('基线容器端口不符');
  await transaction(pool, async client => {
    const {
      rows: [row]
    } = await client.query(
      'SELECT current_database() AS db,current_user AS role,session_user AS login'
    );
    if (row.db !== db.database || row.role !== db.user || row.login !== db.user)
      throw new Error('基线数据库身份不符');
    const marker = 'app.' + policy.service + '_external_baseline';
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [marker]);
    await client.query('CREATE SCHEMA IF NOT EXISTS app');
    const files = policy.externalBaseline.map(file => [
      file,
      readFileSync(join(root, file), 'utf8')
    ]);
    const digest = createHash('sha256').update(JSON.stringify(files)).digest('hex');
    if ((await client.query('SELECT to_regclass($1) AS id', [marker])).rows[0].id) {
      const { rows } = await client.query('SELECT digest FROM ' + marker);
      if (rows.length !== 1 || rows[0].digest !== digest)
        throw new Error('外部基线与本地卷不一致，请备份后人工升级或改用新卷');
      return;
    }
    if (!files.length) return;
    for (const [, sql] of files) await client.query(sql);
    await client.query('CREATE TABLE ' + marker + ' (digest text PRIMARY KEY)');
    await client.query('INSERT INTO ' + marker + ' VALUES ($1)', [digest]);
  });
}
