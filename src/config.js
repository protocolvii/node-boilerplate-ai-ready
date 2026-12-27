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

function integer(env, key, max, fallback, min = 1) {
  if (env[key] === undefined && fallback !== undefined) return fallback;
  const value = required(env, key);
  if (!/^[0-9]+$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new Error(key + ' 必须是 ' + min + ' 到 ' + max + ' 之间的整数');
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

function passwordFile(env, key) {
  const file = required(env, key);
  let password;
  try {
    password = readFileSync(file, 'utf8').replace(/\r?\n$/, '');
  } catch {
    throw new Error(key + ' 无法读取');
  }
  if (!password.trim()) throw new Error(key + ' 内容为空');
  return password;
}

export function databaseConfig(env) {
  const host = hostname(env, 'DB__HOST');
  const port = integer(env, 'DB__PORT', 65535);
  const database = required(env, 'DB__NAME');
  const user = required(env, 'DB__USER');
  const max = integer(env, 'DB__POOL_MAX', 1000, 10);
  const password = passwordFile(env, 'DB__PASSWORD_FILE');
  return Object.freeze({
    host,
    port,
    database,
    user,
    max,
    statement_timeout: integer(env, 'DB__STATEMENT_TIMEOUT_MS', 2147483647, 5000),
    lock_timeout: integer(env, 'DB__LOCK_TIMEOUT_MS', 2147483647, 3000),
    idle_in_transaction_session_timeout: integer(
      env,
      'DB__IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS',
      2147483647,
      10000
    ),
    password
  });
}

// 只信任显式配置的反向代理：false（默认）、true、跳数，或逗号分隔的可信地址/CIDR/loopback 等关键字。
function trustProxy(env) {
  const value = env.APP__TRUST_PROXY;
  if (value === undefined || value === '' || value === 'false') return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    if (hops > 10) throw new Error('APP__TRUST_PROXY 跳数过大');
    return hops;
  }
  const items = value.split(',').map(item => item.trim());
  const ok = item =>
    item === 'loopback' ||
    item === 'linklocal' ||
    item === 'uniquelocal' ||
    isIP(item) > 0 ||
    /^[0-9a-fA-F:.]+\/\d+$/.test(item);
  if (!items.length || !items.every(ok)) throw new Error('APP__TRUST_PROXY 非法');
  return items.join(',');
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
    auth: authConfig(env),
    db: Object.keys(env).some(key => key.startsWith('DB__')) ? databaseConfig(env) : undefined,
    app: Object.freeze({
      host,
      port: env.NODE_ENV === 'test' && env.APP__PORT === '0' ? 0 : integer(env, 'APP__PORT', 65535),
      bodyLimit: integer(env, 'APP__BODY_LIMIT', Number.MAX_SAFE_INTEGER, 1048576),
      shutdownTimeout: integer(env, 'APP__SHUTDOWN_TIMEOUT', 2147483647, 10000),
      trustProxy: trustProxy(env)
    })
  });
}

function secret(env, key) {
  const file = required(env, key);
  let raw;
  try {
    raw = readFileSync(file, 'utf8').trim();
  } catch {
    throw new Error(key + ' 无法读取');
  }
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error(key + ' 需要 32 字节十六进制密钥');
  return Buffer.from(raw, 'hex');
}

export function authMode(env) {
  if (env.AUTH__MODE === undefined)
    return Object.keys(env).some(key => /^(AUTH|REDIS)__/.test(key)) ? 'full' : 'disabled';
  if (!['disabled', 'verify', 'full'].includes(env.AUTH__MODE)) throw new Error('AUTH__MODE 非法');
  return env.AUTH__MODE;
}

export function authConfig(env) {
  const mode = authMode(env);
  if (mode === 'disabled') return undefined;
  const jwt = secret(env, 'AUTH__JWT_KEY_FILE');
  const sub = secret(env, 'AUTH__SUB_KEY_FILE');
  if (jwt.equals(sub)) throw new Error('AUTH__SUB_KEY_FILE 必须使用独立密钥');
  const keyPrefix = env.REDIS__KEY_PREFIX === undefined ? '' : env.REDIS__KEY_PREFIX;
  if (
    typeof keyPrefix !== 'string' ||
    keyPrefix.length > 128 ||
    (keyPrefix && !/^[A-Za-z0-9_-]+(?::[A-Za-z0-9_-]+)*$/.test(keyPrefix))
  )
    throw new Error('REDIS__KEY_PREFIX 非法');
  const password = passwordFile(env, 'REDIS__PASSWORD_FILE');
  const normalized = password.trim().toLowerCase();
  if (normalized === jwt.toString('hex') || normalized === sub.toString('hex'))
    throw new Error('REDIS__PASSWORD_FILE 必须使用独立凭证');
  return Object.freeze({
    mode,
    jwt,
    sub,
    access: integer(env, 'AUTH__ACCESS_TTL', 2147483647, 7200),
    refresh: integer(env, 'AUTH__REFRESH_TTL', 2147483647, 604800),
    redis: Object.freeze({
      keyPrefix,
      host: hostname(env, 'REDIS__HOST'),
      port: integer(env, 'REDIS__PORT', 65535),
      username: env.REDIS__USERNAME === undefined ? undefined : required(env, 'REDIS__USERNAME'),
      database: integer(env, 'REDIS__DB', 15, 0, 0),
      password
    })
  });
}
