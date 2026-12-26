import assert from 'node:assert/strict';
import { load } from '../../scripts/contract/files.js';
import { inventory } from '../../scripts/contract/routes.js';

export async function contractClient(app) {
  const contract = load(await inventory());
  if (!contract) return app;
  return {
    async inject(options) {
      const { method, url, payload } = options;
      const path = url.replace(/^\/authorizations\/(.+)$/, '/authorizations/{auth_uuid}');
      const operation = [...contract.operations.values()].find(
        op => op.key === method + ' ' + path
      );
      assert.ok(operation, method + ' ' + path);
      if (operation.request) operation.request(payload);
      else assert.equal(payload, undefined);
      for (const param of operation.params.values()) {
        assert.equal(param.in, 'path');
        param.check(url.split('/').at(-1));
      }
      const response = await app.inject(options);
      const status = response.statusCode;
      assert.ok(operation.responses.has(status), operation.key + ' 未声明 HTTP ' + status);
      if (status === 204) assert.equal(response.rawPayload.length, 0);
      else {
        assert.match(response.headers['content-type'], /^application\/json/);
        operation.responses.get(status)(response.json());
      }
      return response;
    }
  };
}
