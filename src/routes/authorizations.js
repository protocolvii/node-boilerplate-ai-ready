import * as controller from '../api/authorizations/controller.js';
import * as schemas from '../api/authorizations/schemas.js';

export function registerAuthorizationRoutes(app) {
  app.post('/authorizations', { schema: schemas.login }, controller.login);
  app.put('/authorizations/:auth_uuid', { schema: schemas.session }, controller.refresh);
  app.delete('/authorizations/:auth_uuid', { schema: schemas.session }, controller.logout);
}
