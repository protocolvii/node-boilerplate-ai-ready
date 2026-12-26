import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import schema from '../schemas/log.schema.json' with { type: 'json' };
import { createLogger } from '../../src/lib/logging/index.js';
import { loadConfig } from '../../src/config.js';
import { env } from './app.js';

export const validate = new Ajv({ strictRequired: false }).compile(schema);
export function capture() {
  const lines = [];
  const logger = createLogger(loadConfig({ ...env, LOG__LEVEL: 'trace' }).log, {
    write: line => lines.push(line)
  });
  return {
    logger,
    read: () =>
      lines.map(line => {
        const item = JSON.parse(line);
        assert.ok(validate(item), JSON.stringify(validate.errors));
        return item;
      })
  };
}
export async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'logs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
