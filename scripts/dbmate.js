import { resolve, delimiter } from 'node:path';
import { spawnSync } from 'node:child_process';
import { devNull } from 'node:os';

export function dbmate(config, args, extra = {}) {
  const { host, user, password, port, database } = config;
  const url = new URL('postgres://127.0.0.1');
  url.hostname = host;
  url.username = user;
  url.password = password;
  url.port = port;
  url.pathname = '/' + encodeURIComponent(database);
  url.search = 'sslmode=disable';
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: url.href, ...extra };
  const version = spawnSync('dbmate', ['--version'], { encoding: 'utf8', env });
  if (version.stdout?.trim() !== 'dbmate version 2.39.0') throw new Error('请安装 dbmate 2.39.0');
  const result = spawnSync('dbmate', ['--env-file', devNull, ...args], { env, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('dbmate 执行失败，请检查连接、迁移和导出工具');
  process.stdout.write(result.stdout);
  return result.stdout;
}

export function dumpEnv(db, container) {
  return {
    PATH: resolve('scripts/postgres') + delimiter + process.env.PATH,
    DUMP_CONTAINER: container,
    DUMP_PORT: String(db.port),
    DUMP_USER: db.user,
    DUMP_DB: db.database
  };
}

export function normalizeDump(sql) {
  // pg_dump 每次生成随机的 psql 限制键。
  return sql.replace(/^(\\(?:un)?restrict) [a-zA-Z0-9]+$/gm, '$1');
}
