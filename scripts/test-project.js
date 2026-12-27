import { createHash } from 'node:crypto';
import { basename, resolve } from 'node:path';

export function testProject(base, directory = process.cwd()) {
  const path = resolve(directory);
  const name = basename(path)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
  const suffix = createHash('sha256').update(path).digest('hex').slice(0, 8);
  return base + '-' + name + '-' + suffix;
}
