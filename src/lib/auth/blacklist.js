import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import { transaction } from '../db/index.js';
import { AppError, codes } from '../error/index.js';

export function blacklistKeys(prefix = '') {
  const base = prefix ? prefix + ':auth:' : 'auth:';
  return Object.freeze({ ready: base + 'ready', revoked: jti => base + 'revoked:' + jti });
}

export function createRedis({ username, password, database, keyPrefix, ...socket }, logger) {
  const redis = createClient({
    RESP: 2,
    disableClientInfo: true,
    socket: { ...socket, connectTimeout: 3000 },
    username,
    password,
    database,
    disableOfflineQueue: true,
    commandOptions: { timeout: 3000 }
  });
  Object.defineProperty(redis, 'blacklistKeys', { value: blacklistKeys(keyPrefix) });
  redis.on('error', () => logger?.warn({ category: 'cache' }, 'Redis 连接异常'));
  return redis;
}

const restoring = new WeakMap();

export function restore(db, redis, { force = false } = {}) {
  const pending = restoring.get(redis);
  if (pending) return pending;
  const task = rebuild(db, redis, force).finally(() => restoring.delete(redis));
  restoring.set(redis, task);
  return task;
}

// 独占恢复锁与撤销事务的共享锁互斥。用临时值检测批次之间的 Redis 重启。
async function rebuild(db, redis, force) {
  await transaction(db, async client => {
    await client.query('SELECT pg_advisory_xact_lock(51305)');
    const { ready, revoked } = redis.blacklistKeys;
    if (!force && (await redis.get(ready)) === '1') return;
    const generation = randomUUID();
    if ((await redis.set(ready, generation)) !== 'OK')
      throw new AppError(codes.SERVICE_UNAVAILABLE);
    const { rows } = await client.query(
      'SELECT access_jti, access_exp FROM app.authorizations_blacklist WHERE access_exp>clock_timestamp()'
    );
    for (let start = 0; start < rows.length; start += 500) {
      const batch = rows.slice(start, start + 500);
      const result = await redis.eval(
        `
 assert(redis.call('GET',KEYS[1]) == ARGV[1])
 for i=2,#KEYS do
   assert(redis.call('SET',KEYS[i],'1').ok == 'OK')
   assert(redis.call('PEXPIREAT',KEYS[i],ARGV[i]) == 1)
 end
 return 1`,
        {
          keys: [ready, ...batch.map(row => revoked(row.access_jti))],
          arguments: [generation, ...batch.map(row => String(row.access_exp.getTime()))]
        }
      );
      if (result !== 1) throw new AppError(codes.SERVICE_UNAVAILABLE);
    }
    const result = await redis.eval(
      `
 assert(redis.call('GET',KEYS[1]) == ARGV[1])
 return redis.call('SET',KEYS[1],'1')`,
      { keys: [ready], arguments: [generation] }
    );
    if (result !== 'OK') throw new AppError(codes.SERVICE_UNAVAILABLE);
  });
}

export async function checkBlacklist({ db, redis, auth }, jti) {
  const keys = [redis.blacklistKeys.ready, redis.blacklistKeys.revoked(jti)];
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
  await client.query(
    `INSERT INTO app.authorizations_blacklist(user_id,auth_uuid,access_jti,access_exp)
 SELECT * FROM unnest($1::integer[],$2::uuid[],$3::uuid[],$4::timestamptz[])`,
    [
      rows.map(row => row.user_id),
      rows.map(row => row.uuid),
      rows.map(row => row.access_jti),
      rows.map(row => row.access_exp)
    ]
  );
  // 先写缓存再提交。提交结果不明时保留拒绝，禁止删除可能已经生效的撤销。
  try {
    const now = Date.now();
    const active = rows.filter(row => row.access_exp.getTime() > now);
    if (!active.length) return;
    const batch = redis.multi();
    for (const row of active) {
      const name = redis.blacklistKeys.revoked(row.access_jti);
      batch.set(name, '1').pExpireAt(name, row.access_exp.getTime());
    }
    const replies = await batch.exec();
    if (
      replies.length !== active.length * 2 ||
      replies.some((reply, i) => reply !== (i % 2 === 0 ? 'OK' : 1))
    )
      throw new Error('撤销缓存写入失败');
  } catch {
    throw new AppError(codes.SERVICE_UNAVAILABLE);
  }
}

export async function requireBlacklist(redis) {
  if ((await redis.get(redis.blacklistKeys.ready)) !== '1')
    throw new AppError(codes.SERVICE_UNAVAILABLE);
}

export async function ensureBlacklist(db, redis) {
  if ((await redis.get(redis.blacklistKeys.ready)) === '1') return;
  await restore(db, redis);
  if ((await redis.get(redis.blacklistKeys.ready)) !== '1')
    throw new AppError(codes.SERVICE_UNAVAILABLE);
}
