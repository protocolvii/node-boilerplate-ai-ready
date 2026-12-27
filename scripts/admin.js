import { authMode, databaseConfig } from '../src/config.js';
import { createPool } from '../src/lib/db/index.js';
import { initializeAdmin } from '../src/api/user/accounts.js';
if (authMode(process.env) !== 'full') {
  process.stderr.write('管理员初始化仅允许 AUTH__MODE=full\n');
  process.exit(1);
}
let db;
try {
  if (process.stdin.isTTY) throw new Error();
  process.stdin.setEncoding('utf8');
  let password = '';
  for await (const chunk of process.stdin) {
    password += chunk;
    if (password.length > 2050) throw new Error();
  }
  db = createPool(databaseConfig(process.env));
  await initializeAdmin(db, process.argv[2], password.replace(/\r?\n$/, ''));
  process.stdout.write('管理员已初始化\n');
} catch {
  process.stderr.write('初始化失败，请检查用户名、标准输入密码、已有管理员及数据库配置\n');
  process.exitCode = 1;
} finally {
  await db?.end();
}
