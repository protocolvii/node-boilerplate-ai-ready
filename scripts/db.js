import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { databaseConfig } from '../src/config.js';
import { dbmate, newMigration, dumpStandalone, normalizeDump } from './dbmate.js';
const [command, name] = process.argv.slice(2);
const db = databaseConfig(process.env);
if (command === 'new') {
  newMigration(db, name);
} else {
  if (!['migrate', 'status', 'dump', 'rollback'].includes(command))
    throw new Error('未知数据库操作');
  const compose = (...args) =>
    execFileSync('docker', ['compose', '--env-file', '.env.local', '-f', 'compose.yaml', ...args], {
      encoding: 'utf8'
    }).trim();
  if (db.host !== '127.0.0.1' || compose('port', 'postgres', '5432') !== '127.0.0.1:' + db.port)
    throw new Error('仅允许开发容器');
  if (command === 'status') {
    await dbmate(db, 'status');
  } else {
    const dir = mkdtempSync('db/.dump-');
    try {
      const file = dir + '/schema.sql';
      if (command !== 'dump') await dbmate(db, command);
      dumpStandalone(db, file, compose('ps', '-q', 'postgres'));
      const schema = 'db/schema.sql';
      const read = path => normalizeDump(readFileSync(path, 'utf8'));
      if (!existsSync(schema) || read(file) !== read(schema)) renameSync(file, schema);
      process.stdout.write('已核对 db/schema.sql\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
