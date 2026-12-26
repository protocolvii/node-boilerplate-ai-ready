import { readFileSync } from 'node:fs';
import pkg from '../package.json' with { type: 'json' };
import { isIP } from 'node:net';

function required(env, key) {
  const value = env[key];
  if (value === undefined) throw new Error(key + ' 未设置');
  if (typeof value !== 'string') throw new Error(key + ' 必须是字符串');
  if (!value.trim()) throw new Error(key + ' 不能为空');
  return value;
}

function integer(env, key, max, fallback) {
  if (env[key] === undefined && fallback !== undefined) return fallback;
  const value = required(env, key);
  if (!/^[0-9]+$/.test(value) || Number(value) < 1 || Number(value) > max) {
    throw new Error(key + ' 必须是 1 到 ' + max + ' 之间的整数');
  }
  return Number(value);
}

function hostname(env, key) {
  const host = required(env, key);
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  if (
    !isIP(host) &&
    (host.length > 253 ||
      /^[0-9.]+$/.test(host) ||
      !host.split('.').every(part => label.test(part)))
  ) {
    throw new Error(key + ' 必须是 IP 地址或主机名');
  }
  return host;
}

export function databaseConfig(env) {
  const host = hostname(env, 'DB__HOST');
  const port = integer(env, 'DB__PORT', 65535);
  const database = required(env, 'DB__NAME');
  const user = required(env, 'DB__USER');
  const max = integer(env, 'DB__POOL_MAX', 1000, 10);
  const file = required(env, 'DB__PASSWORD_FILE');
  let password;
  try {
    password = readFileSync(file, 'utf8').replace(/\r?\n$/, '');
  } catch {
    throw new Error('DB__PASSWORD_FILE 无法读取');
  }
  if (!password.trim()) throw new Error('DB__PASSWORD_FILE 内容为空');
  return Object.freeze({ host, port, database, user, max, password });
}

export function loadConfig(env = process.env) {
  const host = hostname(env, 'APP__HOST');
  const mode = env.NODE_ENV ?? 'development';
  const defaults = {
    local: 'debug',
    development: 'debug',
    test: 'warn',
    staging: 'info',
    production: 'info'
  };
  if (!Object.hasOwn(defaults, mode)) throw new Error('NODE_ENV 非法');
  const level = env.LOG__LEVEL ?? defaults[mode];
  if (!['trace', 'debug', 'info', 'warn', 'error', 'fatal'].includes(level))
    throw new Error('LOG__LEVEL 非法');
  const worker = env.NODE_APP_INSTANCE ?? '0';
  if (!/^\d+$/.test(worker)) throw new Error('NODE_APP_INSTANCE 非法');
  const log = Object.freeze({
    env: mode,
    level,
    worker,
    service: env.APP__NAME === undefined ? pkg.name : required(env, 'APP__NAME'),
    dir: env.LOG__DIR === undefined ? 'logs' : required(env, 'LOG__DIR')
  });
  return Object.freeze({
    log,
    db: Object.keys(env).some(key => key.startsWith('DB__')) ? databaseConfig(env) : undefined,
    app: Object.freeze({
      host,
      port: env.NODE_ENV === 'test' && env.APP__PORT === '0' ? 0 : integer(env, 'APP__PORT', 65535),
      bodyLimit: integer(env, 'APP__BODY_LIMIT', Number.MAX_SAFE_INTEGER, 1048576),
      shutdownTimeout: integer(env, 'APP__SHUTDOWN_TIMEOUT', 2147483647, 10000)
    })
  });
}
