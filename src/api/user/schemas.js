import { fields, password } from '../../lib/validation/schemas.js';
export const changePassword = {
  querystring: fields({}),
  body: fields({
    old_password: password('原密码'),
    new_password: password('新密码'),
    confirm_password: password('确认密码')
  })
};
export const current = { querystring: fields({}) };
export const userResponse = fields({
  id: { type: 'integer' },
  username: { type: 'string' },
  uuid: { type: 'string', format: 'uuid' },
  mobile: { type: ['string', 'null'] },
  last_login_time: { type: ['string', 'null'], format: 'date-time' },
  last_login_ip: { type: ['string', 'null'] },
  user_type: { type: 'integer' }
});
