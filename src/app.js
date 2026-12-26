import { randomUUID } from 'node:crypto';
import { AccessController } from './lib/logging/access.js';
import Fastify from 'fastify';
import { handleError, installErrors } from './lib/error/handler.js';
import { installValidation, parseQuery } from './lib/validation/index.js';
import { registerRoutes } from './routes/index.js';

export function buildApp({
  config,
  redis = null,
  db = null,
  logger = false,
  routes = registerRoutes
}) {
  const app = Fastify({
    logController: new AccessController(),
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    bodyLimit: config.app.bodyLimit,
    routerOptions: { querystringParser: parseQuery },
    frameworkErrors: handleError,
    ...(logger ? { loggerInstance: logger } : { logger: false })
  });
  app.decorate('db', db);
  app.decorate('redis', redis);
  app.decorate('auth', config.auth ?? null);
  app.removeContentTypeParser('text/plain');
  installErrors(app);
  installValidation(app);
  app.register(routes);
  return app;
}
