import { createClient } from 'redis';
import { transaction } from '../db/index.js';
import { AppError, codes } from '../error/index.js';

const ready = 'auth:ready';
const key = jti => 'auth:revoked:' + jti;
export function createRedis({ password, ...socket }, logger) {
  const redis = createClient({
    socket: { ...socket, connectTimeout: 3000 },
    password,
    disableOfflineQueue: true,
    commandOptions: { timeout: 3000 }
  });
  redis.on('error', () => logger?.warn({ category: 'cache' }, 'Redis 连接异常'));
  return redis;
}

// 独占恢复锁与撤销事务的共享锁互斥，避免恢复快照漏掉尚未提交的撤销。
export async function restore(db, redis) {
  await transaction(db, async client => {
    await client.query('SELECT pg_advisory_xact_lock(51305)');
    const { rows } = await client.query(
      'SELECT access_jti, access_exp FROM app.authorizations_blacklist WHERE access_exp>clock_timestamp()'
    );
    // 同一个脚本最后才发布可用标记。重启丢失全部键时重新恢复。
    await redis.eval(
      `
 for i=2,#KEYS do
   redis.call('SET',KEYS[i],'1','PXAT',ARGV[i-1])
 end
 return redis.call('SET',KEYS[1],'1')`,
      {
        keys: [ready, ...rows.map(row => key(row.access_jti))],
        arguments: rows.map(row => String(row.access_exp.getTime()))
      }
    );
  });
}

export async function checkBlacklist({ db, redis, auth }, jti) {
  const keys = [ready, key(jti)];
  let state;
  try {
    state = await redis.mGet(keys);
    if (state[0] !== '1') {
      if (auth?.mode !== 'full') throw new Error();
      await restore(db, redis);
      state = await redis.mGet(keys);
      if (state[0] !== '1') throw new Error();
    }
  } catch {
    throw new AppError(codes.SERVICE_UNAVAILABLE);
  }
  if (state[1] !== null) throw new AppError(codes.UNAUTHORIZED);
}

export async function revoke(client, redis, rows) {
  if (!rows.length) return;
  await client.query('SELECT pg_advisory_xact_lock_shared(51305)');
  for (const row of rows) {
    await client.query(
      'INSERT INTO app.authorizations_blacklist(user_id,auth_uuid,access_jti,access_exp) VALUES($1,$2,$3,$4)',
      [row.user_id, row.uuid, row.access_jti, row.access_exp]
    );
  }
  // 先写缓存再提交。提交结果不明时保留拒绝，禁止删除可能已经生效的撤销。
  try {
    const batch = redis.multi();
    for (const row of rows)
      batch.set(key(row.access_jti), '1', {
        expiration: { type: 'PXAT', value: row.access_exp.getTime() }
      });
    await batch.exec();
  } catch {
    throw new AppError(codes.SERVICE_UNAVAILABLE);
  }
}

export async function requireBlacklist(redis) {
  if ((await redis.get(ready)) !== '1') throw new AppError(codes.SERVICE_UNAVAILABLE);
}

export async function ensureBlacklist(db, redis) {
  if ((await redis.get(ready)) === '1') return;
  await restore(db, redis);
  if ((await redis.get(ready)) !== '1') throw new AppError(codes.SERVICE_UNAVAILABLE);
}
