import * as controller from '../api/hello/controller.js';
import * as schemas from '../api/hello/schemas.js';

export function registerHelloRoutes(app) {
  app.get(
    '/hello',
    { schema: schemas.hello, config: { operationId: 'hello', scope: null, contract: false } },
    controller.hello
  );
}
