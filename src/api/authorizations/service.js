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

const windows = new WeakMap();
function countAttempt(auth, ip, username) {
  const { loginWindow = 60000, loginAttempts = 5 } = auth;
  if (!windows.has(auth)) windows.set(auth, new Map());
  const entries = windows.get(auth);
  const now = performance.now();
  // 固定窗口按创建时间排列，限制随机用户名占用的内存。
  for (const [key, value] of entries) {
    if (value.end > now) break;
    entries.delete(key);
  }
  const key = JSON.stringify([ip, username]);
  let entry = entries.get(key);
  if (!entry) {
    if (entries.size >= 10000) throw new AppError(codes.SERVICE_UNAVAILABLE);
    entry = { end: now + loginWindow, count: 0 };
    entries.set(key, entry);
  }
  if (entry.count >= loginAttempts) throw new AppError(codes.SERVICE_UNAVAILABLE);
  entry.count++;
  return () => {
    if (entries.get(key) === entry) entries.delete(key);
  };
}

export async function login({ db, ip, auth, redis }, input) {
  const reset = countAttempt(auth, ip, input.username);
  let verified;
  try {
    verified = await verifyLogin(db, input, auth.hashConcurrency);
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
  reset();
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
