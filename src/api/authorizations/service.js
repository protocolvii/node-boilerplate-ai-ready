import * as model from './model.js';
import { verifyLogin, activeUser, recordLogin } from '../user/accounts.js';
import { AppError, codes } from '../../lib/error/index.js';
import { transaction } from '../../lib/db/index.js';
import { issue } from '../../lib/auth/tokens.js';
import { revoke } from '../../lib/auth/blacklist.js';

function response({ sid, access, refresh }, { created_at, updated_at }, ttl) {
  return {
    id: sid,
    access_token: access.token,
    refresh_token: refresh.token,
    expires_in: ttl,
    created_at,
    updated_at
  };
}

export async function login({ db, ip, auth, redis }, input) {
  let verified;
  try {
    verified = await verifyLogin(db, input);
  } catch (error) {
    if (error instanceof AppError) await model.audit(db, 'denied', ip);
    throw error;
  }
  if (!redis.isReady) throw new AppError(codes.SERVICE_UNAVAILABLE);
  const result = await transaction(db, async client => {
    const user = await recordLogin(client, verified, ip);
    const pair = await issue(auth, user);
    const dates = await model.insert(client, user.id, pair);
    await model.audit(client, 'login', ip, user.id, pair.sid);
    return response(pair, dates, auth.access);
  });
  return result;
}

export function refresh({ db, ip, auth, redis }, { id, sid, jti }) {
  return transaction(db, async client => {
    const user = await activeUser(client, id);
    const pair = await issue(auth, user, sid);
    const old = await model.rotate(client, id, pair, jti);
    if (!old) throw new AppError(codes.UNAUTHORIZED);
    await model.audit(client, 'refresh', ip, id, sid);
    await revoke(client, redis, [old]);
    return response(pair, old, auth.access);
  });
}

export function logout({ db, ip, redis }, { id, sid, jti }) {
  return transaction(db, async client => {
    await activeUser(client, id);
    const rows = await model.retire(client, id, sid, jti);
    if (!rows.length) throw new AppError(codes.UNAUTHORIZED);
    await model.audit(client, 'logout', ip, id, sid);
    await revoke(client, redis, rows);
  });
}

export async function revokeAll(client, { ip, redis }, { id, sid, jti }) {
  const rows = await model.retire(client, id);
  if (!rows.some(row => row.uuid === sid && row.access_jti === jti && row.access_exp > Date.now()))
    throw new AppError(codes.UNAUTHORIZED);
  await model.audit(client, 'password', ip, id, sid);
  // 刷新令牌仍有效的会话也须关闭，仅撤销未过期的访问令牌。
  const now = Date.now();
  await revoke(
    client,
    redis,
    rows.filter(row => row.access_exp > now)
  );
}
