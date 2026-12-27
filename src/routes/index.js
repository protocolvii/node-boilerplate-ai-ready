import { registerAuthorizationRoutes } from './authorizations.js';
import { registerHealthRoutes } from './health.js';
import { registerHelloRoutes } from './hello.js';
import { registerUserRoutes } from './user.js';

export async function registerRoutes(app) {
  registerHealthRoutes(app);
  registerHelloRoutes(app);
  if (app.auth?.mode === 'full') {
    registerAuthorizationRoutes(app);
    registerUserRoutes(app);
  }
}
