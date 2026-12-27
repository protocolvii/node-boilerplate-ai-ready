import { execFileSync } from 'node:child_process';
import { authMode } from '../src/config.js';
const profile = authMode(process.env) === 'disabled' ? [] : ['--profile', 'auth'];
execFileSync(
  'docker',
  ['compose', '--env-file', '.env.local', '-f', 'compose.yaml', ...profile, 'up', '-d', '--wait'],
  { stdio: 'inherit' }
);
