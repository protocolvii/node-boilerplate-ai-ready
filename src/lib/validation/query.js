import qs from 'qs';
import { codes } from '../error/index.js';

export const queryFailure = Symbol('queryFailure');
export const arrayLimit = 50;
const options = {
  duplicates: 'combine',
  comma: false,
  allowDots: false,
  allowPrototypes: false,
  plainObjects: true,
  depth: 1,
  strictDepth: true,
  parameterLimit: 100,
  arrayLimit,
  throwOnLimitExceeded: true
};

function keyFailure(pairs) {
  const children = new Set();
  const shapes = new Map();
  for (const pair of pairs) {
    const key = decodeURIComponent(pair.split('=', 1)[0].replaceAll('+', ' '));
    const match = /^([^.[\]\s]+)(?:\[([^.[\]\s]+)\])?$/u.exec(key);
    if (!match) return codes.PARAM_STRUCTURE_INVALID;
    const [, name, child] = match;
    if ([name, child].some(part => part === 'prototype' || Object.hasOwn(Object.prototype, part)))
      return codes.PARAM_STRUCTURE_INVALID;
    if (child !== undefined && /^\d+$/.test(child)) return codes.PARAM_STRUCTURE_INVALID;
    const nested = child !== undefined;
    if (shapes.has(name) && shapes.get(name) !== nested) return codes.PARAM_STRUCTURE_INVALID;
    if (nested && children.has(key)) return codes.PARAM_INVALID;
    if (nested) children.add(key);
    shapes.set(name, nested);
  }
}

// 路由器调用解析器时尚未进入 Fastify 错误处理链。
export function parseQuery(raw) {
  try {
    if (raw.length > 8192 || Buffer.byteLength(raw) > 8192)
      return { [queryFailure]: codes.PARAM_LENGTH_INVALID };
    const pairs = raw.split('&', options.parameterLimit + 1);
    if (pairs.length > options.parameterLimit)
      return { [queryFailure]: codes.PARAM_LENGTH_INVALID };
    const failure = raw && keyFailure(pairs);
    if (failure) return { [queryFailure]: failure };
    return qs.parse(raw, options);
  } catch (error) {
    return {
      [queryFailure]:
        error instanceof RangeError ? codes.PARAM_LENGTH_INVALID : codes.PARAM_STRUCTURE_INVALID
    };
  }
}
