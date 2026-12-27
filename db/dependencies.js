// 只声明调用方依赖的能力。列定义为 [format_type, 是否可空]。
export default {
  users: {
    columns: {
      id: ['integer', false],
      uuid: ['uuid', false],
      username: ['text', false],
      password_hash: ['text', false],
      mobile: ['text', true],
      user_type: ['smallint', false],
      is_enabled: ['smallint', false],
      is_del: ['smallint', false],
      last_login_time: ['timestamp with time zone', true],
      last_login_ip: ['inet', true],
      updated_at: ['timestamp with time zone', false]
    },
    unique: [[['id']], [['uuid'], '(is_del = 0)'], [['username'], '(is_del = 0)']],
    privileges: ['SELECT', 'INSERT', 'UPDATE']
  },
  authorizations: {
    columns: {
      id: ['integer', false],
      uuid: ['uuid', false],
      user_id: ['integer', false],
      refresh_jti: ['uuid', false],
      refresh_exp: ['timestamp with time zone', false],
      access_jti: ['uuid', false],
      access_exp: ['timestamp with time zone', false],
      created_at: ['timestamp with time zone', false],
      is_del: ['smallint', false],
      updated_at: ['timestamp with time zone', false]
    },
    unique: [
      [['id']],
      ...['uuid', 'refresh_jti', 'access_jti'].map(name => [[name], '(is_del = 0)'])
    ],
    privileges: ['SELECT', 'INSERT', 'UPDATE']
  },
  authorizations_blacklist: {
    columns: {
      user_id: ['integer', false],
      auth_uuid: ['uuid', false],
      access_jti: ['uuid', false],
      access_exp: ['timestamp with time zone', false]
    },
    unique: [[['access_jti']]],
    privileges: ['SELECT', 'INSERT']
  },
  authorizations_logs: {
    columns: {
      user_id: ['integer', true],
      auth_uuid: ['uuid', true],
      event: ['text', false],
      client_ip: ['inet', false]
    },
    unique: [],
    privileges: ['INSERT']
  }
};
