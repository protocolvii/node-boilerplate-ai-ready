import * as model from './model.js';
import { matches, hashPassword } from '../../lib/auth/password.js';
import { AppError, codes } from '../../lib/error/index.js';
import { project } from '../../lib/error/project.js';
import { transaction } from '../../lib/db/index.js';

export async function verifyLogin(db, { username, password }, limit) {
  const row = await model.credentials(db, username);
  // 未命中账号也执行一次同成本运算，避免快速失败暴露账号是否存在。
  if (!row) await hashPassword(password, limit);
  if (!row || !(await matches(row.password_hash, password, limit)))
    throw new AppError(project.INVALID_LOGIN);
  if (!row.is_enabled) throw new AppError(project.DISABLED);
  return row;
}
export async function activeUser(client, id) {
  const user = await model.lockUser(client, id);
  if (!user) throw new AppError(codes.UNAUTHORIZED);
  return user;
}
export async function recordLogin(client, verified, ip) {
  const user = await activeUser(client, verified.id);
  if (user.password_hash !== verified.password_hash) throw new AppError(project.INVALID_LOGIN);
  await model.markLogin(client, user.id, ip);
  return user;
}
export async function initializeAdmin(db, name, password) {
  if (!name?.trim() || [...name].length > 100 || !password || [...password].length > 1024)
    throw new Error('初始化输入无效');
  const hash = await hashPassword(password);
  await transaction(db, async client => {
    if (!(await model.initialize(client, name, hash)).rowCount) throw new Error('已有管理员');
  });
}
