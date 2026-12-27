import { AppError, codes } from '../../lib/error/index.js';
import { project } from '../../lib/error/project.js';
import { transaction } from '../../lib/db/index.js';
import { hashPassword, matches } from '../../lib/auth/password.js';
import { revokeAll } from '../authorizations/service.js';
import { activeUser } from './accounts.js';
import * as model from './model.js';

export async function current({ db }, id) {
  const user = await model.profile(db, id);
  if (!user) throw new AppError(codes.UNAUTHORIZED);
  return user;
}

export async function changePassword(
  ctx,
  identity,
  { old_password, new_password, confirm_password }
) {
  if (new_password !== confirm_password) throw new AppError(project.PASSWORD_MISMATCH);
  await transaction(ctx.db, async client => {
    const user = await activeUser(client, identity.id);
    if (!(await matches(user.password_hash, old_password, ctx.auth.hashConcurrency)))
      throw new AppError(project.OLD_PASSWORD);
    await model.setPassword(
      client,
      user.id,
      await hashPassword(new_password, ctx.auth.hashConcurrency)
    );
    await revokeAll(client, ctx, identity);
  });
}
