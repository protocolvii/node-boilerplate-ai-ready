import * as auth from '../api/authorizations/controller.js';
import * as sessions from '../api/authorizations/schemas.js';
import * as user from '../api/user/controller.js';
import * as users from '../api/user/schemas.js';

export async function registerRoutes(app) {
  app.get('/health/live', async () => ({ status: 'ok' }));
  if (!app.auth) return;
  app.post('/authorizations', { schema: sessions.login }, auth.login);
  app.put('/authorizations/:auth_uuid', { schema: sessions.session }, auth.refresh);
  app.delete('/authorizations/:auth_uuid', { schema: sessions.session }, auth.logout);
  app.get('/user', { schema: users.current }, user.current);
  app.put('/user/password', { schema: users.changePassword }, user.changePassword);
}
