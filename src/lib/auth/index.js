import { AppError, codes } from '../error/index.js';
import { readToken } from './tokens.js';
import { checkBlacklist } from './blacklist.js';

export function context(request) {
  const { db, redis, auth } = request.server;
  return { db, redis, auth, ip: request.ip, log: request.log };
}

export async function authenticate(request, scope) {
  const { id, scopes } = await authenticateSession(request, scope);
  return { id, scopes };
}

export async function authenticateSession(request, scope = 'ROLE_MEMBER') {
  const headers = request.raw.rawHeaders;
  let count = 0;
  for (let i = 0; i < headers.length; i += 2)
    if (headers[i].toLowerCase() === 'authorization') count++;
  if (count !== 1) throw new AppError(codes.UNAUTHORIZED);
  const identity = await readToken(request.server.auth, request.headers.authorization, scope);
  if (request.params.auth_uuid && identity.sid !== request.params.auth_uuid.toLowerCase())
    throw new AppError(codes.UNAUTHORIZED);
  await checkBlacklist(request.server, identity.jti);
  if (identity.exp <= Date.now() / 1000) throw new AppError(codes.UNAUTHORIZED);
  return identity;
}
