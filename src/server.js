import { createRedis, restore } from './lib/auth/blacklist.js';
import { createPool } from './lib/db/index.js';
import { openLogs } from './lib/logging/index.js';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

function handleSignals(app, timeout, logs) {
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    const timer = setTimeout(() => {
      process.stderr.write('服务关闭超时\n');
      process.exit(1);
    }, timeout);
    try {
      try {
        await app.close();
        logs.logger.info({ category: 'system' }, '服务已关闭');
      } finally {
        await logs.close();
      }
      clearTimeout(timer);
    } catch {
      process.stderr.write('服务关闭失败\n');
      process.exitCode = 1;
    }
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

async function start() {
  const config = loadConfig();
  const { host, port, shutdownTimeout } = config.app;
  const logs = await openLogs(config.log).catch(() => {
    throw new Error('日志初始化失败，请检查 LOG__DIR');
  });
  let app;
  let db;
  let redis;
  try {
    if (config.db) db = createPool(config.db, logs.logger);
    if (config.auth) {
      if (!db) throw new Error('鉴权需要数据库');
      redis = createRedis(config.auth.redis, logs.logger);
      await Promise.race([
        redis.connect(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Redis 连接超时')), 5000).unref()
        )
      ]);
      await restore(db, redis);
    }
    app = buildApp({ config, db, redis, logger: logs.logger });
    if (db) app.addHook('onClose', async () => db.end());
    if (redis)
      app.addHook('onClose', async () => {
        if (redis.isOpen) redis.destroy();
      });
    await app.listen({ host, port });
  } catch (err) {
    logs.logger.fatal({ category: 'system', err }, '服务启动失败');
    try {
      if (app) await app.close();
      else {
        if (redis?.isOpen) redis.destroy();
        await db?.end();
      }
    } finally {
      await logs.close();
    }
    throw new Error(
      app ? '监听失败，请检查 APP__HOST 和 APP__PORT' : '请检查数据库、迁移和 Redis 配置',
      { cause: err }
    );
  }
  handleSignals(app, shutdownTimeout, logs);
  if (port === 0) process.send?.({ port: app.server.address().port });
}

try {
  await start();
} catch (error) {
  process.stderr.write('启动失败：' + error.message + '\n');
  process.exitCode = 1;
}
