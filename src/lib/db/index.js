import { Pool } from 'pg';

export function createPool(config, logger) {
  if (!config) throw new Error('缺少数据库配置');
  const pool = new Pool({ ...config, connectionTimeoutMillis: 5000 });
  pool.on('error', err => logger?.error({ category: 'database', err }, '空闲数据库连接断开'));
  return pool;
}

export async function checkDatabase(pool) {
  await pool.query({ text: 'SELECT 1', query_timeout: 1000 });
}

export function isUniqueViolation(error) {
  return error?.code === '23505';
}

export async function transaction(pool, work) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    const commit = await client.query('COMMIT');
    if (commit.command !== 'COMMIT') throw new Error('事务已中止');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      discard = true;
      throw new AggregateError([error, rollbackError], '事务回滚失败', { cause: rollbackError });
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
