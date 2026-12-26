import { buildApp } from './app.js';
import { loadConfig } from './config.js';

function handleSignals(app, timeout) {
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    const timer = setTimeout(() => {
      process.stderr.write('服务关闭超时\n');
      process.exit(1);
    }, timeout);
    try {
      await app.close();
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
  const app = buildApp({ config });
  try {
    await app.listen({ host, port });
  } catch {
    await app.close();
    throw new Error('监听失败，请检查 APP__HOST 和 APP__PORT');
  }
  handleSignals(app, shutdownTimeout);
  if (port === 0) process.send?.({ port: app.server.address().port });
}

try {
  await start();
} catch (error) {
  process.stderr.write('启动失败：' + error.message + '\n');
  process.exitCode = 1;
}
