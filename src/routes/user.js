import * as controller from '../api/user/controller.js';
import * as schemas from '../api/user/schemas.js';

export function registerUserRoutes(app) {
  app.get('/user', { schema: schemas.current }, controller.current);
  app.put('/user/password', { schema: schemas.changePassword }, controller.changePassword);
}
