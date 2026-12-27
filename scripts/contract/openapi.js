import assert from 'node:assert/strict';
import Ajv from 'ajv/dist/2020.js';
import formats from 'ajv-formats';
import system from '../../docs/system-error-codes.json' with { type: 'json' };
import { baseline } from './routes.js';

function pointer(doc, ref) {
  assert.match(ref, /^#\//);
  return ref
    .slice(2)
    .split('/')
    .reduce((value, key) => {
      key = decodeURIComponent(key).replaceAll('~1', '/').replaceAll('~0', '~');
      assert.ok(value && Object.hasOwn(value, key), '引用不存在 ' + ref);
      return value[key];
    }, doc);
}

export function inspect(doc, routes, project) {
  assert.match(doc.openapi, /^3\.1\.\d+$/);
  assert.ok(doc.info.title && doc.info.version);
  const bearer = doc.components.securitySchemes.bearer;
  assert.ok(bearer.type === 'http' && bearer.scheme === 'bearer');
  const registry = new Map(
    [...system, ...Object.values(project)].map(row => [row.errcode, row.http])
  );
  const ajv = new Ajv({
    strict: true,
    allErrors: true,
    ownProperties: true,
    coerceTypes: false,
    useDefaults: false,
    removeAdditional: false
  });
  formats(ajv, ['uuid', 'date', 'date-time', 'email']);
  for (const key of ['components', 'example', 'x-note']) ajv.addKeyword(key);
  function references(node, seen = new Set()) {
    if (!node || typeof node !== 'object') return;
    assert.ok(!seen.has(node), '循环 YAML 别名');
    seen.add(node);
    if (Object.hasOwn(node, '$ref')) pointer(doc, node.$ref);
    for (const value of Object.values(node)) references(value, seen);
    seen.delete(node);
  }
  references(doc);
  function resolve(node) {
    const seen = new Set();
    while (node?.$ref) {
      assert.ok(!seen.has(node), '循环对象引用');
      seen.add(node);
      node = pointer(doc, node.$ref);
    }
    return node;
  }
  const components = { schemas: doc.components.schemas };
  function compile(schema) {
    assert.ok(schema && typeof schema === 'object', '缺少 JSON Schema');
    const check = ajv.compile({ components, allOf: [schema] });
    assert.ok(!check.$async);
    return data => assert.ok(check(data), ajv.errorsText(check.errors, { dataVar: 'JSON' }));
  }
  for (const schema of Object.values(components.schemas)) compile(schema);
  const operations = new Map();
  const json = node => node.content['application/json'].schema;
  for (const [path, item] of Object.entries(doc.paths)) {
    assert.match(path, /^\//);
    // 健康探针属于运维端点，不参与业务契约对照。
    if (path.startsWith('/health/')) continue;
    for (const [method, op] of Object.entries(item)) {
      if (['parameters', 'description', 'summary'].includes(method)) continue;
      assert.match(method, /^(get|put|post|delete|patch|head|options|trace)$/);
      const id = op.operationId;
      const key = method.toUpperCase() + ' ' + path;
      // 后端自有端点（contract:false）与健康探针：契约里写了也跳过对照。
      if (routes?.ignored?.has(key)) continue;
      assert.ok(
        typeof id === 'string' && id.trim() && !operations.has(id),
        '重复或缺少 operationId ' + key
      );
      const security = op.security ?? doc.security;
      assert.ok(
        Array.isArray(security) &&
          (security.length === 0 ||
            (security.length === 1 &&
              Array.isArray(security[0]?.bearer) &&
              security[0].bearer.every(scope => typeof scope === 'string'))),
        id + ' security'
      );
      const local = routes?.get(id);
      if (routes) {
        assert.ok(local, '本地缺少实现 ' + id + ' ' + key);
        assert.equal(local.key, key, '路由不一致 ' + key);
        assert.deepEqual(security, local.scope ? [{ bearer: [local.scope] }] : [], id + ' scope');
      }
      const params = new Map();
      for (const param of [...(item.parameters ?? []), ...(op.parameters ?? [])].map(resolve)) {
        assert.ok(['path', 'query', 'header'].includes(param.in));
        const field = { path: 'params', query: 'querystring', header: 'headers' }[param.in];
        const name = param.name;
        assert.ok(
          typeof name === 'string' && name && typeof (param.required ?? false) === 'boolean'
        );
        if (local) {
          assert.ok(local.schema?.[field]?.properties[name], id + ' 参数 ' + name);
          assert.equal(
            param.required ?? false,
            local.schema[field].required?.includes(name) ?? false
          );
        }
        if (param.in === 'path') {
          assert.ok(param.required && path.includes('{' + name + '}'));
        }
        const index = param.in + ':' + name;
        assert.ok(!params.has(index), index);
        params.set(index, { ...param, check: compile(param.schema) });
      }
      for (const [, name] of path.matchAll(/\{([^}]+)\}/g))
        assert.ok(params.has('path:' + name), name);
      for (const [field, location] of Object.entries({
        params: 'path',
        querystring: 'query',
        headers: 'header'
      }))
        for (const name of Object.keys(local?.schema?.[field]?.properties ?? {}))
          assert.ok(params.has(location + ':' + name), name);
      const body = resolve(op.requestBody);
      if (local) assert.equal(Boolean(body), Boolean(local.schema?.body), id + ' body');
      if (body) assert.equal(body.required, true);
      const request = body && compile(json(body));
      const responses = new Map();
      const allowed = new Set();
      for (const [status, value] of Object.entries(op.responses)) {
        assert.match(status, /^[245]\d\d$/);
        const response = resolve(value);
        assert.ok(response.description);
        if (status === '204') {
          assert.equal(response.content, undefined);
          responses.set(204, null);
          continue;
        }
        const schema = json(response);
        const validate = compile(schema);
        responses.set(Number(status), validate);
        if (Number(status) >= 400) {
          const error = resolve(schema);
          for (const field of ['errcode', 'errmsg']) assert.ok(error.required.includes(field));
          const code = resolve(error.properties.errcode);
          const values = code.enum ?? [code.const];
          assert.ok(values.length);
          for (const n of values) {
            assert.equal(registry.get(n), Number(status), id + ' 错误码 ' + n);
            validate({ errcode: n, errmsg: '错误' });
            allowed.add(n);
          }
        }
      }
      assert.ok(
        [...responses.keys()].some(n => n < 300),
        id
      );
      if (local && Object.hasOwn(baseline, id)) {
        const [, , status, business] = baseline[id];
        assert.deepEqual(
          [...responses.keys()].filter(n => n < 300),
          [status],
          id
        );
        assert.deepEqual(
          [...allowed].filter(n => !system.some(row => row.errcode === n)).sort(),
          business,
          id
        );
        for (const n of [
          400008,
          400013,
          ...(local.scope ? [100403] : []),
          ...(body ? [400001, 400002, 400005, 400006, 400009, 400011, 400012] : []),
          ...(path.includes('{') ? [400004] : [])
        ])
          assert.ok(allowed.has(n), id + ' 缺少错误码 ' + n);
      }
      operations.set(id, { key, params, request, responses });
    }
  }
  for (const id of routes?.keys() ?? []) assert.ok(operations.has(id), '契约缺少路由 ' + id);
  return operations;
}
