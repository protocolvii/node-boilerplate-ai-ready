import { dbmate } from './dbmate.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('缺少迁移角色 DATABASE_URL');
await dbmate(url, 'migrate');
await dbmate(url, 'status');
