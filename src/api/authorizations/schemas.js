import { fields, password } from '../../lib/validation/schemas.js';
export const login = {
  querystring: fields({}),
  body: fields({
    username: { type: 'string', title: '用户名', minLength: 1, maxLength: 100 },
    password: password('密码')
  })
};
export const session = {
  querystring: fields({}),
  params: fields({
    auth_uuid: { title: '会话标识', type: 'string', format: 'uuid', pattern: '^[a-fA-F0-9-]{36}$' }
  })
};
const date = { type: 'string', format: 'date-time' };
export const tokenResponse = fields({
  id: { type: 'string', format: 'uuid' },
  access_token: { type: 'string' },
  refresh_token: { type: 'string' },
  expires_in: { type: 'integer' },
  created_at: date,
  updated_at: date
});
