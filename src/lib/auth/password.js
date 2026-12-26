import { Algorithm, hash, verify } from '@node-rs/argon2';

export function hashPassword(password) {
  return hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
    outputLen: 32
  });
}
export async function matches(phc, password) {
  return phc.startsWith('$argon2id$') && verify(phc, password);
}
