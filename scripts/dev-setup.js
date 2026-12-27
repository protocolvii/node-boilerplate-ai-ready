import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { parseEnv } from 'node:util';

const file = '.env.local';
let source = existsSync(file) ? readFileSync(file, 'utf8') : '';
const current = parseEnv(source);
const defaults = parseEnv(readFileSync('.env.example', 'utf8'));
const mode = process.env.AUTH__MODE ?? current.AUTH__MODE ?? 'full';
if (!['disabled', 'verify', 'full'].includes(mode)) throw new Error('AUTH__MODE 非法');
defaults.AUTH__MODE = mode;
const probes = [];
try {
  for (const [key, value] of Object.entries(defaults)) {
    if (key !== 'AUTH__MODE' && mode === 'disabled' && /^(REDIS|AUTH)__/.test(key)) continue;
    if (mode === 'verify' && key.endsWith('_TTL')) continue;
    const port = ['DB__PORT', 'REDIS__PORT'].includes(key);
    if (current[key] && !(port && process.argv.includes('--reselect'))) continue;
    let setting = value;
    if (port) {
      const probe = createServer();
      await new Promise((resolve, reject) =>
        probe.once('error', reject).listen(0, '127.0.0.1', resolve)
      );
      probes.push(probe);
      setting = probe.address().port;
    }
    if (key in current) {
      const line = new RegExp('^([ \\t]*(?:export[ \\t]+)?' + key + '[ \\t]*=).*$', 'gm');
      if (source.match(line)?.length !== 1) throw new Error(key + ' 请检查重复或多行配置');
      source = source.replace(line, () => key + '=' + setting);
    } else source += (source && !source.endsWith('\n') ? '\n' : '') + key + '=' + setting + '\n';
  }
  for (const key of [
    'DB__PASSWORD_FILE',
    'REDIS__PASSWORD_FILE',
    'AUTH__JWT_KEY_FILE',
    'AUTH__SUB_KEY_FILE'
  ]) {
    if (mode === 'disabled' && key !== 'DB__PASSWORD_FILE') continue;
    if (parseEnv(source)[key] !== defaults[key]) continue;
    mkdirSync('.secrets', { recursive: true, mode: 0o700 });
    if (!existsSync(defaults[key]))
      writeFileSync(defaults[key], randomBytes(32).toString('hex'), {
        flag: 'wx',
        mode: 0o600
      });
  }
  writeFileSync(file, source, { mode: 0o600 });
} finally {
  for (const probe of probes) probe.close();
}
