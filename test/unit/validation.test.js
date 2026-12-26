import test from 'node:test';
import assert from 'node:assert/strict';
import { createCompiler } from '../../src/lib/validation/compiler.js';
import { validationError } from '../../src/lib/validation/errors.js';
const compiler = createCompiler();
const compile = schema => compiler({ schema });

test('严格编译仅接受已登记注解和参数内部 Schema', () => {
  const parameter = {
    name: 'q',
    in: 'query',
    schema: { type: 'string', example: 'a', examples: ['a'], deprecated: true, 'x-note': '说明' }
  };
  assert.equal(compile(parameter.schema)('a'), true);
  for (const schema of [
    parameter,
    { minimun: 1 },
    { 'x-unknown': 1 },
    { type: 'string', format: 'uri' },
    { $async: true }
  ])
    assert.throws(() => compile(schema));
});

test('四种格式正反例', () => {
  for (const [format, value] of Object.entries({
    uuid: '123e4567-e89b-12d3-a456-426614174000',
    date: '2024-02-29',
    'date-time': '2024-02-29T12:00:00Z',
    email: 'a@example.org'
  })) {
    const validate = compile({ type: 'string', format });
    assert.equal(validate(value), true);
    assert.equal(validate('!').error.errcode, 400004);
  }
});

test('本地引用与 2020 元组，禁止多余位置', () => {
  const validate = compile({
    type: 'array',
    $defs: { id: { type: 'integer', minimum: 1 } },
    prefixItems: [{ $ref: '#/$defs/id' }],
    items: false,
    minItems: 1
  });
  assert.equal(validate([2]), true);
  assert.equal(validate([0]).error.errcode, 400003);
  assert.equal(validate([1, 2]).error.errcode, 400010);
});

test('每个关键字映射到稳定系统码', () => {
  for (const [code, names] of Object.entries({
    400001: 'required dependentRequired',
    400002: 'type',
    400003: 'minimum maximum exclusiveMinimum exclusiveMaximum multipleOf enum const uniqueItems',
    400004: 'format pattern',
    400005: 'minLength maxLength minItems maxItems minProperties maxProperties',
    400009: 'additionalProperties unevaluatedProperties',
    400010: 'oneOf anyOf not if dependentSchemas false items'
  })) {
    for (const keyword of names.split(' ')) {
      const error = validationError([{ keyword, instancePath: '', params: {} }], {});
      assert.equal(error.errcode, Number(code), keyword);
    }
  }
});

test('组合优先选择一致的具体原因，歧义回退结构错误', () => {
  for (const keyword of ['oneOf', 'anyOf']) {
    const validate = compile({ title: '状态', [keyword]: [{ const: 1 }, { const: 2 }] });
    assert.equal(validate(1), true);
    assert.equal(validate(3).error.message, '状态取值不合法');
    const mixed = compile({
      title: '状态',
      [keyword]: [{ type: 'integer' }, { type: 'string', minLength: 2 }]
    });
    assert.equal(mixed('a').error.message, '状态结构不正确');
  }
});

test('校验成功和失败均不删除额外字段，不补默认值', () => {
  const data = { extra: 1 };
  const source = { type: 'object', properties: { page: { type: 'integer', default: 1 } } };
  assert.equal(compile(source)(data), true);
  for (const keyword of ['additionalProperties', 'unevaluatedProperties']) {
    assert.equal(compile({ ...source, [keyword]: false })(data).error.errcode, 400009);
    assert.deepEqual(data, { extra: 1 });
  }
});
