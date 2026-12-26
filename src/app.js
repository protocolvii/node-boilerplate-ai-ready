import Fastify from 'fastify';
import { registerRoutes } from './routes/index.js';

export function buildApp({ config, logger = false }) {
  const app = Fastify({
    bodyLimit: config.app.bodyLimit,
    ...(logger ? { loggerInstance: logger } : { logger: false })
  });

  app.addHook('onRoute', route => {
    if (route.schema?.response !== undefined) {
      throw new Error('禁止注册 schema.response，以免静默裁剪响应字段');
    }
  });
  app.register(registerRoutes);
  return app;
}
