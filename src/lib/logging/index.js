import { once } from 'node:events';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import pino from 'pino';
import roll from 'pino-roll';
import pkg from '../../../package.json' with { type: 'json' };

const sensitive =
  'password old_password new_password confirm_password password_hash access_token refresh_token authorization cookie Authorization Cookie database_url db_password secret private_key id_card token'.split(
    ' '
  );
const redact = ['', 'data.', 'headers.', 'req.headers.'].flatMap(prefix =>
  sensitive.map(key => prefix + key)
);
const unsafe = new RegExp(sensitive.join('|') + '|bearer|://|\\b\\d{17}[0-9x]\\b', 'i');

function message(text) {
  if (typeof text !== 'string' || !text) return '日志事件';
  return unsafe.test(text) ? '[Redacted]' : text.slice(0, 2048);
}

// 异常文本可能包含任意输入，仅保留类型、机器码和栈帧。
function exception(error, level) {
  const type = error?.constructor?.name ?? 'Error';
  const err = { type, message: '异常详情已隐藏' };
  if (typeof error?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code))
    err.code = error.code;
  if (typeof error?.retryable === 'boolean') err.retryable = error.retryable;
  if (error?.cause) err.cause = error.cause.constructor?.name ?? 'Error';
  if (level === 50)
    err.stack =
      String(error?.stack ?? '')
        .split('\n')
        .map(line => line.replace('file:///', '/'))
        .filter(line => /^ {4}at .+\.m?js:\d+:\d+\)?$/.test(line) && !unsafe.test(line))
        .slice(0, 20)
        .join('\n')
        .slice(0, 8192) || type;
  return err;
}

function logMethod([first, second], method, level) {
  const fields = first instanceof Error ? { err: first } : typeof first === 'object' ? first : {};
  const { category = 'application', event, err, errcode, http, data } = fields ?? {};
  const record = { category, event, errcode, http };
  if (err) record.err = exception(err, level);
  if (data !== undefined) {
    try {
      record.data = JSON.stringify(data).length > 16384 ? '[内容过长]' : data;
    } catch {
      record.data = '[无法序列化]';
    }
  }
  // 仅允许显式业务字段，拒绝透传 req、res、headers 等对象。
  return method.call(this, record, message(typeof first === 'string' ? first : second));
}

export function createLogger({ level, service, env }, stream) {
  return pino(
    {
      level,
      base: { service, env, version: pkg.version },
      messageKey: 'message',
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: level => ({ level }) },
      hooks: { logMethod },
      serializers: { err: value => value },
      redact
    },
    stream
  );
}

export const rotation = {
  size: '1g',
  mkdir: true,
  symlink: true,
  limit: { count: 5 }
};

export async function openLogs(config, size = rotation.size) {
  const directory = resolve(config.dir, config.env, 'worker-' + config.worker);
  await mkdir(directory, { recursive: true });
  const stream = await roll({ ...rotation, size, file: resolve(directory, 'app.log') });
  await once(stream, 'ready');
  // pino-roll 的跨进程清理可能把新文件也计入历史。让它管理本次
  // 启动以来的文件，旧历史随每次成功打开新文件逐份淘汰。
  const previous = (await readdir(directory))
    .filter(name => /^app\.\d+\.log$/.test(name) && resolve(directory, name) !== stream.file)
    .sort((a, b) => Number(a.split('.')[1]) - Number(b.split('.')[1]));
  let slots = rotation.limit.count;
  async function trimHistory() {
    while (previous.length > slots) await unlink(resolve(directory, previous.shift()));
  }
  await trimHistory();
  let cleanup = Promise.resolve();
  stream.on('ready', () => {
    if (!previous.length) return;
    slots = Math.max(0, slots - 1);
    cleanup = cleanup.then(trimHistory).catch(error => stream.emit('error', error));
  });
  const logger = createLogger(config, stream);
  async function close() {
    const closed = once(stream, 'close');
    stream.end();
    await closed;
    await cleanup;
  }
  return { logger, stream, close };
}
