import { lstat, readdir, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const mode = process.env.NODE_ENV;
if (!['development', 'local'].includes(mode))
  throw new Error('仅允许清理 development 或 local 日志');
const root = resolve(process.env.LOG__DIR || 'logs');
const folder = join(root, mode);
async function entries(path) {
  const stat = await lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!stat) return [];
  if (!stat.isDirectory()) throw new Error('拒绝清理链接或非目录');
  return readdir(path, { withFileTypes: true });
}
for (const worker of await entries(folder)) {
  if (!worker.isDirectory() || !/^worker-\d+$/.test(worker.name)) continue;
  const path = join(folder, worker.name);
  for (const file of await entries(path)) {
    if (
      (file.isFile() && /^app\.\d+\.log$/.test(file.name)) ||
      (file.isSymbolicLink() && file.name === 'current.log')
    )
      await unlink(join(path, file.name));
  }
}
