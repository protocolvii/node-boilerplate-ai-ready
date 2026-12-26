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

export function loadConfig(env = process.env) {
  const host = required(env, 'APP__HOST');
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  if (
    !isIP(host) &&
    (host.length > 253 ||
      /^[0-9.]+$/.test(host) ||
      !host.split('.').every(part => label.test(part)))
  ) {
    throw new Error('APP__HOST 必须是 IP 地址或主机名');
  }
  return Object.freeze({
    app: Object.freeze({
      host,
      port: env.NODE_ENV === 'test' && env.APP__PORT === '0' ? 0 : integer(env, 'APP__PORT', 65535),
      bodyLimit: integer(env, 'APP__BODY_LIMIT', Number.MAX_SAFE_INTEGER, 1048576),
      shutdownTimeout: integer(env, 'APP__SHUTDOWN_TIMEOUT', 2147483647, 10000)
    })
  });
}
