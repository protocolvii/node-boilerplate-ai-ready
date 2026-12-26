import { randomUUID } from 'node:crypto';
import { CompactEncrypt, compactDecrypt, SignJWT, jwtVerify } from 'jose';
import { AppError, codes } from '../error/index.js';

export const refreshScope = 'ROLE_REFRESH_TOKEN';
const roles = ['ROLE_MEMBER', 'ROLE_ADMIN', 'ROLE_STUDENT'];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export async function issue(keys, user, sid = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  const sub = await new CompactEncrypt(Buffer.from('user:' + user.id))
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .encrypt(keys.sub);
  async function sign(scopes, ttl) {
    const jti = randomUUID();
    const exp = now + ttl;
    const token = await new SignJWT({ sid, scopes, sub, jti, iat: now, exp })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .sign(keys.jwt);
    return { token, jti, exp };
  }
  const access = await sign(
    user.user_type === 10 ? ['ROLE_MEMBER', 'ROLE_ADMIN'] : ['ROLE_MEMBER'],
    keys.access
  );
  const refresh = await sign([refreshScope], keys.refresh);
  return { sid, access, refresh };
}

export async function readToken(keys, header, scope) {
  let identity;
  try {
    const match = /^Bearer ([^\s,]+)$/i.exec(header);
    const {
      payload: { sub, scopes, jti, sid, exp }
    } = await jwtVerify(match[1], keys.jwt, {
      algorithms: ['HS256'],
      typ: 'JWT',
      requiredClaims: ['exp', 'iat', 'sub', 'jti']
    });
    const { plaintext } = await compactDecrypt(sub, keys.sub, {
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM']
    });
    const id = Number(/^user:([1-9]\d*)$/.exec(Buffer.from(plaintext).toString())[1]);
    if (
      !Number.isSafeInteger(id) ||
      id > 2147483647 ||
      !uuid.test(sid) ||
      !uuid.test(jti) ||
      !Array.isArray(scopes) ||
      !scopes.length
    )
      throw new Error();
    const valid =
      scope === refreshScope
        ? scopes.length === 1 && scopes[0] === refreshScope
        : scopes.every(role => roles.includes(role));
    if (!valid) throw new Error();
    identity = { id, scopes, jti, sid, exp };
  } catch {
    throw new AppError(codes.UNAUTHORIZED);
  }
  if (!identity.scopes.includes(scope)) throw new AppError(codes.FORBIDDEN);
  return identity;
}
