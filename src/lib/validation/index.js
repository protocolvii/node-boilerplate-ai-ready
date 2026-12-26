import { AppError, codes } from '../error/index.js';
import { createCompiler } from './compiler.js';
import { compileFields } from './deserialize.js';
import { queryFailure } from './query.js';
export { parseQuery } from './query.js';

export function installValidation(app) {
  app.setValidatorCompiler(createCompiler());
  app.addHook('preValidation', async request => {
    const failure = request.query?.[queryFailure];
    if (failure) throw new AppError(failure, '参数');
  });
  app.addHook('onRoute', route => {
    const { schema, config } = route;
    if (!schema) return;
    if (schema.response !== undefined)
      throw new Error('禁止注册 schema.response，以免静默裁剪响应字段');
    const plans = [];
    for (const part of ['params', 'querystring', 'headers']) {
      const source = schema[part] ?? (part === 'querystring' ? schema.query : undefined);
      if (!source) continue;
      const apply = compileFields(source, config?.serialization?.[part]);
      const key = part === 'querystring' ? 'query' : part;
      if (part === 'headers') plans.push(compileHeaders(source, apply));
      else plans.push(request => apply(request[key]));
    }
    const prepare = async request => {
      if (schema.body && request.body === undefined)
        throw new AppError(codes.PARAM_REQUIRED, schema.body.title ?? '请求体');
      for (const apply of plans) apply(request);
    };
    route.preValidation = [prepare].concat(route.preValidation ?? []);
  });
}

// Node 会合并或丢弃重复头，须从原始头对恢复声明字段的出现次数。
function compileHeaders(schema, apply) {
  const fields = new Set(Object.keys(schema.properties ?? {}));
  return request => {
    const raw = request.raw.rawHeaders;
    const values = new Map();
    for (let i = 0; i < raw.length; i += 2) {
      const name = raw[i].toLowerCase();
      if (!fields.has(name)) continue;
      if (!values.has(name)) values.set(name, []);
      values.get(name).push(raw[i + 1]);
    }
    for (const [name, list] of values) {
      if (list.length > 1) request.headers[name] = list;
    }
    apply(request.headers);
  };
}
