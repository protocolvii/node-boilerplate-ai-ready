import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdir, readFile, readlink } from 'node:fs/promises';
import { join } from 'node:path';
import { capture, temporary, validate } from '../helpers/logging.js';
import { openLogs, rotation } from '../../src/lib/logging/index.js';

test('六级 JSON、事件、脱敏及大字段限制', () => {
  const { logger, read } = capture();
  const levels = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];
  const data = Object.fromEntries(
    'password password_hash access_token refresh_token authorization cookie Authorization Cookie database_url db_password secret private_key id_card'
      .split(' ')
      .map(k => [k, 'CANARY'])
  );
  const err = Object.assign(new Error('CANARY', { cause: new Error('CANARY') }), {
    code: 'EIO',
    retryable: true
  });
  for (const level of levels)
    logger[level]({ ...data, data, headers: data, req: { headers: data }, err }, 'password=CANARY');
  logger.info(
    { category: 'business', event: 'user.created', data: { large: 'x'.repeat(100000) } },
    '创建用户'
  );
  const rows = read();
  assert.deepEqual(
    rows.slice(0, 6).map(r => r.level),
    levels
  );
  assert.doesNotMatch(JSON.stringify(rows), /CANARY|hostname|"pid"/);
  assert.equal(rows[0].data.password, '[Redacted]');
  assert.equal(rows.filter(r => r.err?.stack).length, 1);
  assert.equal(rows[4].err.code, 'EIO');
  assert.ok(JSON.stringify(rows.at(-1)).length < 1024);
  assert.equal(validate({ ...rows.at(-1), event: 'User 123' }), false);
});

test('跨日不滚动，按大小滚动，重启后仍只保留五份历史', { timeout: 10000 }, async t => {
  const dir = await temporary(t);
  const folder = join(dir, 'test', 'worker-0');
  assert.equal(rotation.size, '1g');
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T23:59:58Z') });
  for (const count of [8, 3]) {
    const logs = await openLogs(
      { dir, env: 'test', worker: '0', service: 'sample', level: 'info' },
      '1k'
    );
    try {
      const current = () => readlink(join(folder, 'current.log'));
      const before = await current();
      logs.logger.info('当天');
      t.mock.timers.tick(5000);
      logs.logger.info('次日');
      await new Promise(resolve => logs.logger.flush(resolve));
      assert.equal(await current(), before);
      for (let i = 0; i < count; i++) {
        const done = once(logs.stream, 'cleanup-complete');
        logs.logger.info('x'.repeat(1200));
        await done;
      }
      logs.logger.info('关闭前');
    } finally {
      await logs.close();
    }
    const files = (await readdir(folder)).filter(name => name.startsWith('app.'));
    assert.equal(files.length, 6);
    for (const name of files) {
      const lines = await readFile(join(folder, name), 'utf8');
      for (const line of lines.trim().split('\n')) assert.ok(validate(JSON.parse(line)));
    }
    assert.match(await readFile(join(folder, 'current.log'), 'utf8'), /关闭前/);
  }
});
