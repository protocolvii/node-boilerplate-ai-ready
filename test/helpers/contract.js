import assert from 'node:assert/strict';
import { load } from '../../scripts/contract/files.js';
import { inventory } from '../../scripts/contract/routes.js';

import { compileFields } from '../../src/lib/validation/deserialize.js';
import { parseQuery, queryFailure } from '../../src/lib/validation/query.js';

export function checkParameters(operations, { method = 'GET', url, query, headers = {} }) {
  const target = new URL(url, 'http://localhost');
  const entries =
    typeof query === 'string' ? new URLSearchParams(query) : Object.entries(query ?? {});
  const replaced = new Set();
  for (const [key, value] of entries) {
    if (!replaced.has(key)) target.searchParams.delete(key);
    replaced.add(key);
    for (const item of [value].flat()) target.searchParams.append(key, item);
  }
  const parts = (method.toUpperCase() + ' ' + target.pathname).split('/').map(decodeURIComponent);
  let match;
  for (const operation of operations.values()) {
    const template = operation.key.split('/');
    if (template.length !== parts.length) continue;
    const path = Object.create(null);
    let rank = '';
    const fits = template.every((segment, i) => {
      const name = /^\{([^}]+)\}$/.exec(segment)?.[1];
      rank += name ? '0' : '1';
      if (!name) return segment === parts[i];
      path[name] = parts[i];
      return parts[i] !== '';
    });
    if (fits && (!match || rank > match.rank)) match = { operation, path, rank };
  }
  assert.ok(match, method + ' ' + target.pathname);
  const data = {
    path: match.path,
    query: parseQuery(target.search.slice(1)),
    header: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
  };
  assert.ok(!data.query[queryFailure], 'query 格式非法');
  for (const param of match.operation.params.values()) {
    const key = param.in === 'header' ? param.name.toLowerCase() : param.name;
    const fields = data[param.in];
    if (!Object.hasOwn(fields, key)) {
      assert.ok(!param.required, '缺少 ' + param.in + ' ' + key);
      continue;
    }
    const value = { [key]: fields[key] };
    compileFields({ properties: { [key]: param.schema } }, { [key]: param })(value);
    param.check(value[key]);
  }
  return match.operation;
}

export async function contractClient(app) {
  const contract = load(await inventory());
  if (!contract) return app;
  return {
    async inject(options) {
      const { payload } = options;
      const operation = checkParameters(contract.operations, options);
      if (operation.request) operation.request(payload);
      else assert.equal(payload, undefined);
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
