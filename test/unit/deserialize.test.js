import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, queryFailure } from '../../src/lib/validation/query.js';
import { compileFields } from '../../src/lib/validation/deserialize.js';

test('查询长度按原始字节计算，最多 100 对参数', () => {
  const raw = 'a=' + '字'.repeat(2730);
  assert.equal(parseQuery(raw).a.length, 2730);
  assert.equal(parseQuery(raw + '1')[queryFailure].errcode, 400005);
  const pairs = Array.from({ length: 100 }, (_, i) => 'p' + i + '=a').join('&');
  assert.equal(Object.keys(parseQuery(pairs)).length, 100);
  assert.equal(parseQuery(pairs + '&extra=1')[queryFailure].errcode, 400005);
});

test('深对象不能声明数组或嵌套对象', () => {
  for (const type of ['object', 'array'])
    assert.throws(
      () =>
        compileFields({
          properties: { filter: { type: 'object', properties: { child: { type } } } }
        }),
      /标量/
    );
});
