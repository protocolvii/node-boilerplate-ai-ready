import { email } from '../../../src/lib/validation/schemas.js';
const integer = { type: 'integer' };
const boolean = { type: 'boolean' };
const ids = { type: 'array', items: integer };
export const lookup = {
  schema: {
    params: { type: 'object', properties: { id: integer } },
    headers: { type: 'object', properties: { 'x-test': boolean, 'x-name': { type: 'string' } } },
    querystring: {
      type: 'object',
      additionalProperties: false,
      properties: {
        page: { ...integer, title: '页码' },
        enabled: boolean,
        ids,
        csv: ids,
        filter: {
          type: 'object',
          additionalProperties: false,
          properties: { name: { type: 'string' }, age: integer }
        }
      }
    }
  },
  config: { serialization: { querystring: { csv: { explode: false } } } }
};
export const body = {
  title: '资料',
  type: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', title: '名称', minLength: 2 },
    email: { ...email, title: '用户邮箱' },
    age: { ...integer, title: '年龄', minimum: 0, default: 18 },
    enabled: boolean,
    note: { type: 'string', minLength: 1 }
  }
};
export const response = { type: 'object', properties: { name: { type: 'string' } } };
