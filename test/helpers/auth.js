import { randomBytes } from 'node:crypto';
import { loadConfig } from '../../src/config.js';
import { env } from './app.js';

export function config() {
  return {
    ...loadConfig(env),
    auth: {
      mode: 'full',
      jwt: randomBytes(32),
      sub: randomBytes(32),
      access: 7200,
      refresh: 604800
    }
  };
}
export function requests(app) {
  const send = (method, url, token, payload) =>
    app.inject({
      method,
      url,
      headers: token ? { authorization: 'Bearer ' + token } : {},
      payload
    });
  return {
    login: (username, password) => send('POST', '/authorizations', null, { username, password }),
    current: pair => send('GET', '/user', pair?.access_token),
    refresh: pair => send('PUT', '/authorizations/' + pair.id, pair.refresh_token),
    logout: pair => send('DELETE', '/authorizations/' + pair.id, pair.access_token),
    change: (pair, old_password, new_password, confirm_password = new_password) =>
      send('PUT', '/user/password', pair.access_token, {
        old_password,
        new_password,
        confirm_password
      })
  };
}
