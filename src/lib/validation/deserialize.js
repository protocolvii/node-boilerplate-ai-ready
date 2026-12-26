import { AppError, codes } from '../error/index.js';
import { arrayLimit } from './query.js';

function scalar(type, title) {
  return value => {
    if (typeof value === 'string') {
      if (type === 'integer') {
        if (/^-?(0|[1-9]\d*)$/.test(value) && Number.isSafeInteger(Number(value)))
          return Number(value);
      } else if (type === 'boolean') {
        if (value === 'true' || value === 'false') return value === 'true';
      } else return value;
    }
    throw new AppError(codes.PARAM_INVALID, title);
  };
}

function converter(schema, serialization, nested) {
  const title = schema.title ?? '参数';
  if (nested && ['array', 'object'].includes(schema.type)) throw new Error('深对象仅支持标量');
  if (schema.type === 'object') {
    const apply = compileFields(schema, {}, true);
    return value => {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new AppError(codes.PARAM_INVALID, title);
      apply(value);
      return value;
    };
  }
  if (schema.type !== 'array') return scalar(schema.type, title);
  const item = scalar(schema.items?.type, schema.items?.title ?? title);
  const csv = serialization?.explode === false;
  return value => {
    const values = Array.isArray(value) ? value : [value];
    if (
      values.some(v => typeof v !== 'string') ||
      (csv ? values.length !== 1 : values.some(v => v.includes(',')))
    )
      throw new AppError(codes.PARAM_INVALID, title);
    const parts = csv ? values[0].split(',') : values;
    if (parts.length > arrayLimit) throw new AppError(codes.PARAM_LENGTH_INVALID, title);
    return parts.map(item);
  };
}

export function compileFields(schema, serialization = {}, nested = false) {
  const plan = Object.entries(schema.properties ?? {}).map(([key, field]) => [
    key,
    converter(field, serialization[key], nested)
  ]);
  return data => {
    for (const [key, convert] of plan) {
      if (Object.hasOwn(data, key)) data[key] = convert(data[key]);
    }
  };
}
