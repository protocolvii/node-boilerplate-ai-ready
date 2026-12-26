import assert from 'node:assert/strict';
import registry from '../docs/system-error-codes.json' with { type: 'json' };
import { codes } from '../src/lib/error/codes.js';
assert.equal(registry.length, 15);
assert.equal(new Set(registry.map(row => row.errcode)).size, 15);
assert.deepEqual(Object.keys(codes).sort(), registry.map(row => row.key).sort());
for (const { key, errcode, http } of registry) {
  assert.equal(codes[key].errcode, errcode, key);
  assert.equal(codes[key].http, http, key);
  assert.ok(codes[key].message, key);
}
