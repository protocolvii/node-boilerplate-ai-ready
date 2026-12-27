import { blacklistKeys, createRedis } from '../../src/lib/auth/blacklist.js';
import { createPool } from '../../src/lib/db/index.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { loadConfig } from '../../src/config.js';
import { copyFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';

const env = { APP__HOST: 'localhost', APP__PORT: '65535' };

test('转换端口与限制值，配置只读', () => {
  const { app } = loadConfig({ ...env, APP__BODY_LIMIT: '512', APP__SHUTDOWN_TIMEOUT: '20' });
  assert.deepEqual(app, {
    host: 'localhost',
    port: 65535,
    bodyLimit: 512,
    shutdownTimeout: 20,
    trustProxy: false
  });
  assert.ok(Object.isFrozen(app));
});

test('反向代理信任配置：默认关闭，支持 true、跳数和可信网段', () => {
  assert.equal(loadConfig(env).app.trustProxy, false);
  assert.equal(loadConfig({ ...env, APP__TRUST_PROXY: 'false' }).app.trustProxy, false);
  assert.equal(loadConfig({ ...env, APP__TRUST_PROXY: 'true' }).app.trustProxy, true);
  assert.equal(loadConfig({ ...env, APP__TRUST_PROXY: '1' }).app.trustProxy, 1);
  assert.equal(
    loadConfig({ ...env, APP__TRUST_PROXY: 'loopback, 10.0.0.0/8' }).app.trustProxy,
    'loopback,10.0.0.0/8'
  );
  for (const value of ['-1', '11', 'yes', '10.0.0.0/8,', 'not-a-proxy'])
    assert.throws(() => loadConfig({ ...env, APP__TRUST_PROXY: value }), /APP__TRUST_PROXY/);
});

test('区分缺失、空白和类型错误', () => {
  assert.throws(() => loadConfig({}), /APP__HOST 未设置/);
  assert.throws(() => loadConfig({ ...env, APP__HOST: ' ' }), /不能为空/);
  assert.throws(() => loadConfig({ ...env, APP__PORT: 80 }), /字符串/);
});

test('拒绝非法主机、端口、请求体上限和超时', () => {
  for (const [key, values] of Object.entries({
    APP__HOST: ['999.0.0.1', 'bad host'],
    APP__PORT: ['0', '-1', '65536', '1.5', '1e3', '80x'],
    APP__BODY_LIMIT: ['0', ''],
    APP__SHUTDOWN_TIMEOUT: ['2147483648']
  })) {
    for (const value of values) {
      assert.throws(() => loadConfig({ ...env, [key]: value }), new RegExp(key));
    }
  }
});

for (const port of [undefined, 'invalid-value']) {
  test('端口' + (port ? '非法' : '缺失') + '时入口启动失败且不输出配置值', () => {
    const result = spawnSync(process.execPath, ['src/server.js'], {
      env: { APP__HOST: '127.0.0.1', APP__PORT: port },
      encoding: 'utf8',
      timeout: 5000
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /APP__PORT/);
    assert.doesNotMatch(result.stderr, /invalid-value/);
  });
}

test('按环境选择日志级别并校验覆盖值和目录', () => {
  for (const [mode, level] of Object.entries({
    local: 'debug',
    development: 'debug',
    test: 'warn',
    staging: 'info',
    production: 'info'
  })) {
    const log = loadConfig({ ...env, NODE_ENV: mode }).log;
    assert.equal(log.level, level);
    assert.equal(log.dir, 'logs');
  }
  assert.equal(loadConfig({ ...env, LOG__LEVEL: 'trace' }).log.level, 'trace');
  for (const [key, value] of Object.entries({
    LOG__LEVEL: 'silent',
    LOG__DIR: ' ',
    APP__NAME: '',
    NODE_ENV: '../',
    NODE_APP_INSTANCE: '../'
  }))
    assert.throws(() => loadConfig({ ...env, [key]: value }), new RegExp(key));
  const result = spawnSync(process.execPath, ['src/server.js'], {
    env: { ...env, LOG__LEVEL: 'bad' },
    encoding: 'utf8',
    timeout: 5000
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /LOG__LEVEL/);
});

test('数据库配置成组校验，读取文件凭证', async () => {
  const input = {
    ...env,
    DB__HOST: '127.0.0.1',
    DB__PORT: '5432',
    DB__NAME: 'sample',
    DB__USER: 'sample',
    DB__PASSWORD_FILE: 'package.json'
  };
  const { db } = loadConfig(input);
  assert.ok(Object.isFrozen(db));
  for (const [field, fallback] of Object.entries({
    statement_timeout: 5000,
    lock_timeout: 3000,
    idle_in_transaction_session_timeout: 10000
  })) {
    const key = 'DB__' + field.toUpperCase() + '_MS';
    assert.equal(db[field], fallback);
    for (const value of ['', '0', '2147483648'])
      assert.throws(() => loadConfig({ ...input, [key]: value }), new RegExp(key));
    const pool = createPool(loadConfig({ ...input, [key]: '123' }).db);
    try {
      assert.equal(pool.options[field], 123);
    } finally {
      await pool.end();
    }
  }
  assert.equal(db.max, 10);
  assert.equal(db.port, 5432);
  assert.match(db.password, /node-boilerplate/);
  for (const [key, value] of Object.entries({
    DB__HOST: 'bad host',
    DB__PORT: '65536',
    DB__NAME: '',
    DB__USER: undefined,
    DB__POOL_MAX: '0',
    DB__PASSWORD_FILE: 'missing-file'
  })) {
    assert.throws(() => loadConfig({ ...input, [key]: value }), new RegExp(key));
  }
});

test('鉴权配置使用独立密钥与秒数，拒绝部分配置', t => {
  const dir = mkdtempSync(tmpdir() + '/auth-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = {
    ...env,
    AUTH__JWT_KEY_FILE: dir + '/jwt',
    AUTH__SUB_KEY_FILE: dir + '/sub',
    REDIS__HOST: 'localhost',
    REDIS__PASSWORD_FILE: dir + '/redis',
    REDIS__PORT: '6379'
  };
  assert.throws(() => loadConfig(input), /AUTH__JWT_KEY_FILE/);
  for (const file of [
    input.AUTH__JWT_KEY_FILE,
    input.AUTH__SUB_KEY_FILE,
    input.REDIS__PASSWORD_FILE
  ])
    writeFileSync(file, randomBytes(32).toString('hex'));
  const { auth } = loadConfig(input);
  assert.equal(auth.mode, 'full');
  assert.equal(loadConfig(env).auth, undefined);
  assert.equal(
    loadConfig({ ...input, AUTH__MODE: 'disabled', AUTH__JWT_KEY_FILE: 'missing' }).auth,
    undefined
  );
  for (const mode of ['', 'bad', ' '])
    assert.throws(() => loadConfig({ ...env, AUTH__MODE: mode }), /AUTH__MODE/);
  for (const mode of ['verify', 'full']) {
    const settings = { ...input, AUTH__MODE: mode };
    assert.equal(loadConfig(settings).auth.mode, mode);
    for (const key of Object.keys(input).filter(k => !k.startsWith('APP__')))
      assert.throws(() => loadConfig({ ...settings, [key]: undefined }), new RegExp(key));
  }
  assert.equal(auth.access, 7200);
  assert.equal(auth.refresh, 604800);
  assert.equal(auth.redis.port, 6379);
  assert.equal(auth.redis.keyPrefix, '');
  assert.equal(auth.redis.username, undefined);
  assert.equal(auth.redis.database, 0);
  for (const value of ['', '-1', '16', '1.5', ' 1', 0])
    assert.throws(() => loadConfig({ ...input, REDIS__DB: value }), /REDIS__DB/);
  for (const value of ['', ' ', 1])
    assert.throws(() => loadConfig({ ...input, REDIS__USERNAME: value }), /REDIS__USERNAME/);
  for (const file of [input.AUTH__JWT_KEY_FILE, input.AUTH__SUB_KEY_FILE])
    assert.throws(() => loadConfig({ ...input, REDIS__PASSWORD_FILE: file }), /独立凭证/);
  writeFileSync(input.REDIS__PASSWORD_FILE, '\n');
  assert.throws(() => loadConfig(input), /REDIS__PASSWORD_FILE/);
  for (const ending of ['', '\n', '\r\n']) {
    const password = ' Raw:P@ss 字 ';
    writeFileSync(input.REDIS__PASSWORD_FILE, password + ending);
    const settings = loadConfig({
      ...input,
      AUTH__MODE: 'verify',
      REDIS__USERNAME: 'reader',
      REDIS__DB: '15',
      REDIS__KEY_PREFIX: 'foo'
    }).auth.redis;
    assert.equal(settings.username, 'reader');
    assert.equal(settings.password, password);
    assert.equal(settings.database, 15);
    const client = createRedis(settings);
    assert.equal(client.options.password, password);
    assert.equal(client.options.username, 'reader');
    assert.equal(client.options.database, 15);
    assert.equal(client.options.RESP, 2);
    assert.equal(client.options.disableClientInfo, true);
    assert.equal(client.blacklistKeys.ready, 'foo:auth:ready');
    for (const key of ['username', 'password', 'database', 'keyPrefix'])
      assert.ok(!(key in client.options.socket));
  }
  for (const prefix of ['', 'A-1_b:prod', 'x'.repeat(128)]) {
    const { keyPrefix } = loadConfig({ ...input, REDIS__KEY_PREFIX: prefix }).auth.redis;
    assert.equal(keyPrefix, prefix);
    const keys = blacklistKeys(keyPrefix);
    const base = prefix ? prefix + ':' : '';
    assert.equal(keys.ready, base + 'auth:ready');
    assert.equal(keys.revoked('id'), base + 'auth:revoked:id');
  }
  for (const prefix of [
    null,
    1,
    ' ',
    'a b',
    'a\n',
    ':a',
    'a:',
    'x::y',
    'a.b',
    '中',
    'x'.repeat(129)
  ])
    assert.throws(() => loadConfig({ ...input, REDIS__KEY_PREFIX: prefix }), /REDIS__KEY_PREFIX/);
  assert.equal(
    loadConfig({ ...input, AUTH__ACCESS_TTL: '33', AUTH__REFRESH_TTL: '60' }).auth.access,
    33
  );
  for (const [key, value] of Object.entries({
    AUTH__JWT_KEY_FILE: 'package.json',
    AUTH__SUB_KEY_FILE: input.AUTH__JWT_KEY_FILE,
    AUTH__ACCESS_TTL: '0',
    AUTH__REFRESH_TTL: '-2',
    REDIS__PORT: '65536',
    REDIS__HOST: '',
    REDIS__PASSWORD_FILE: 'missing'
  }))
    assert.throws(() => loadConfig({ ...input, [key]: value }), new RegExp(key));
});

test('开发初始化按模式生成文件，禁用时仅准备数据库密码', t => {
  for (const mode of ['disabled', 'verify', 'full']) {
    const cwd = mkdtempSync(tmpdir() + '/setup-');
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    copyFileSync('.env.example', cwd + '/.env.example');
    const result = spawnSync(process.execPath, [process.cwd() + '/scripts/dev-setup.js'], {
      cwd,
      env: { AUTH__MODE: mode },
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
      readdirSync(cwd + '/.secrets').sort(),
      mode === 'disabled' ? ['postgres'] : ['jwt', 'postgres', 'redis', 'sub']
    );
  }
});
