import { checkDatabase } from '../lib/db/index.js';
import { ensureBlacklist, requireBlacklist } from '../lib/auth/blacklist.js';
import { AppError, codes } from '../lib/error/index.js';

export function registerHealthRoutes(app) {
  const live = { config: { operationId: 'live', scope: null } };
  const ready = { config: { operationId: 'ready', scope: null } };
  app.get('/health/live', live, async () => ({ status: 'ok' }));

  // 超时只结束当前请求。底层探测结束前共享同一次检查，避免积压连接。
  let pending;
  async function probe() {
    if (app.db) await checkDatabase(app.db);
    if (app.auth?.mode === 'verify') await requireBlacklist(app.redis);
    if (app.auth?.mode === 'full') await ensureBlacklist(app.db, app.redis);
  }
  app.get('/health/ready', ready, async () => {
    const unavailable = new AppError(codes.SERVICE_UNAVAILABLE);
    if ((!app.db && app.auth?.mode !== 'verify') || app.draining) throw unavailable;
    pending ??= probe().finally(() => {
      pending = undefined;
    });
    let timer;
    try {
      await Promise.race([
        pending,
        new Promise((_, reject) => {
          timer = setTimeout(reject, 1000);
        })
      ]);
    } catch {
      throw unavailable;
    } finally {
      clearTimeout(timer);
    }
    if (app.draining) throw unavailable;
    return { status: 'ok' };
  });
}
