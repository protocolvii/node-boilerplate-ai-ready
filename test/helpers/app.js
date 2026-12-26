import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';

export const env = { NODE_ENV: 'test', APP__HOST: '127.0.0.1', APP__PORT: '0' };

export function createTestApp(t) {
  const app = buildApp({ config: loadConfig(env) });
  t.after(() => app.close());
  return app;
}
