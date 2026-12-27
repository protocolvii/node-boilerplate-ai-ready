import { registerAuthorizationRoutes } from './authorizations.js';
import { registerHealthRoutes } from './health.js';
import { registerUserRoutes } from './user.js';

export async function registerRoutes(app) {
  registerHealthRoutes(app);
  if (app.auth?.mode === 'full') {
    registerAuthorizationRoutes(app);
    registerUserRoutes(app);
  }
}
