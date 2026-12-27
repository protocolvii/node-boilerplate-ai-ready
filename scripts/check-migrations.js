import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

import { ownership } from './ownership.js';
const { dir, shared } = ownership;
const versions = new Set();
for (const file of readdirSync(dir)) {
  if (shared && file === '.gitkeep') continue;
  const version = /^(\d{14})_[a-z][a-z0-9_]*\.sql$/.exec(file)?.[1];
  if (!version || versions.has(version)) throw new Error('迁移名称非法或时间戳重复 ' + file);
  const iso = version.replace(/(....)(..)(..)(..)(..)(..)/, '$1-$2-$3T$4:$5:$6.000Z');
  if (new Date(iso).toISOString() !== iso) throw new Error('迁移日期非法 ' + file);
  versions.add(version);
}
if (!shared && !versions.size) throw new Error('缺少迁移');
const baseline = process.env.MIGRATIONS_BASE ?? 'HEAD';
const git = (...args) => execFileSync('git', args);
const hash = data => createHash('sha256').update(data).digest('hex');
const files = git('ls-tree', '-r', '--name-only', baseline, '--', dir)
  .toString()
  .trim()
  .split('\n');
for (const file of files.filter(Boolean)) {
  if (shared && file === dir + '/.gitkeep') continue;
  if (hash(readFileSync(file)) !== hash(git('show', baseline + ':' + file)))
    throw new Error('禁止修改已发布迁移 ' + file);
}
