import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { decodeJwt, SignJWT, CompactEncrypt } from 'jose';
import vector from '../fixtures/password.json' with { type: 'json' };
import { hashPassword, matches } from '../../src/lib/auth/password.js';
import { issue, readToken, refreshScope } from '../../src/lib/auth/tokens.js';
import { canRead, canWrite } from '../../src/lib/auth/ownership.js';

test('标准向量、Python 随机盐 t=4 与本机随机盐互验，原文保留空白', async () => {
  const { password, phc, python } = vector;
  const local = await hashPassword(password);
  assert.match(local, /^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
  assert.notEqual(local, await hashPassword(password));
  for (const value of [phc, python, local]) {
    assert.ok(await matches(value, password));
    assert.equal(await matches(value, password + ' '), false);
  }
  assert.equal(await matches('legacy', password), false);
});

test('读交集，写全覆盖，空集合拒绝，批量先检查再写入', () => {
  assert.ok(canRead([1], [1, 2]));
  assert.ok(canWrite([1, 2], [2, 1]));
  for (const fn of [canRead, canWrite]) {
    assert.equal(fn([], [1]), false);
    assert.equal(fn([1], []), false);
    assert.equal(fn([1], [2]), false);
  }
  const records = [{ owners: [1] }, { owners: [1, 2] }];
  if (records.every(row => canWrite([1], row.owners))) records.forEach(row => (row.changed = true));
  assert.deepEqual(records, [{ owners: [1] }, { owners: [1, 2] }]);
});

test('自定义有效期、角色与主体命名空间分离', async () => {
  const keys = { jwt: randomBytes(32), sub: randomBytes(32), access: 31, refresh: 71 };
  const { access, refresh } = await issue(keys, { id: 5, user_type: 0 });
  for (const [pair, ttl, scope] of [
    [access, 31, 'ROLE_MEMBER'],
    [refresh, 71, refreshScope]
  ]) {
    const claims = decodeJwt(pair.token);
    assert.equal(claims.exp - claims.iat, ttl);
    assert.notEqual(claims.sub, '5');
    const identity = await readToken(keys, 'Bearer ' + pair.token, scope);
    assert.equal(identity.id, 5);
    assert.deepEqual(identity.scopes, [scope]);
  }
  await assert.rejects(readToken(keys, 'Bearer ' + access.token, 'ROLE_ADMIN'), {
    statusCode: 403,
    errcode: 100404
  });
  const sub = await new CompactEncrypt(Buffer.from('student:5'))
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .encrypt(keys.sub);
  for (const change of [
    { sub },
    { exp: 1 },
    { scopes: [refreshScope, 'ROLE_MEMBER'] },
    { jti: null }
  ]) {
    const token = await new SignJWT({ ...decodeJwt(access.token), ...change })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .sign(keys.jwt);
    await assert.rejects(readToken(keys, 'Bearer ' + token, 'ROLE_MEMBER'), {
      statusCode: 401,
      errcode: 100403
    });
  }
});
