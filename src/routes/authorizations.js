import * as controller from '../api/authorizations/controller.js';
import * as schemas from '../api/authorizations/schemas.js';

export function registerAuthorizationRoutes(app) {
  app.post(
    '/authorizations',
    { schema: schemas.login, config: { operationId: 'login', scope: null } },
    controller.login
  );
  app.put(
    '/authorizations/:auth_uuid',
    { schema: schemas.session, config: { operationId: 'refresh', scope: 'ROLE_REFRESH_TOKEN' } },
    controller.refresh
  );
  app.delete(
    '/authorizations/:auth_uuid',
    { schema: schemas.session, config: { operationId: 'logout', scope: 'ROLE_MEMBER' } },
    controller.logout
  );
}
