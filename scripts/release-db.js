import { dbmate } from './dbmate.js';

import { loadOwnership } from './ownership.js';

const policy = await loadOwnership('db/ownership.js', { required: true });
if (
  policy.mode !== process.env.RELEASE_DB_MODE ||
  policy.service !== process.env.RELEASE_DB_SERVICE
)
  throw new Error('发布归属不符，请核对 RELEASE_DB_MODE 和 RELEASE_DB_SERVICE');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('缺少迁移角色 DATABASE_URL');
await dbmate(url, 'migrate', policy);
await dbmate(url, 'status', policy);
