import { Algorithm, hash, verify } from '@node-rs/argon2';

import { AppError, codes } from '../error/index.js';

let running = 0;
async function limited(limit, work) {
  if (running >= limit) throw new AppError(codes.SERVICE_UNAVAILABLE);
  running++;
  try {
    return await work();
  } finally {
    running--;
  }
}

export function hashPassword(password, limit = 2) {
  return limited(limit, () =>
    hash(password, {
      algorithm: Algorithm.Argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
      outputLen: 32
    })
  );
}
export async function matches(phc, password, limit = 2) {
  return phc.startsWith('$argon2id$') && limited(limit, () => verify(phc, password));
}
