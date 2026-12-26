import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from '../../scripts/contract/parse.js';

test('契约 YAML 保留字符串、核心标量和行内集合，与 JSON 等价', () => {
  const data = parse(`
# 鉴权接口
openapi: 3.1.1
info: {title: "用户", version: '1.0'}
status: draft
servers:
  - url: /api
paths:
  /authorizations:
    post:
      tags: [鉴权, 'true', "001", yes]
      required: true
      responses:
        '200':
          schema: { $ref: '#/components/schemas/Login' }
limits: [0, 1.5, false, null]
`);
  const expected = {
    openapi: '3.1.1',
    info: { title: '用户', version: '1.0' },
    status: 'draft',
    servers: [{ url: '/api' }],
    paths: {
      '/authorizations': {
        post: {
          tags: ['鉴权', 'true', '001', 'yes'],
          required: true,
          responses: { 200: { schema: { $ref: '#/components/schemas/Login' } } }
        }
      }
    },
    limits: [0, 1.5, false, null]
  };
  assert.deepEqual(data, expected);
  assert.deepEqual(parse(JSON.stringify(expected)), expected);
});

test('契约 YAML 拒绝歧义键、引用、危险数据和解析警告', () => {
  for (const [source, reason] of [
    ['a: 1\n"a": 2', /重复键/],
    ['200: ok', /字符串键/],
    ['? [a, b]\n: 1', /字符串键/],
    ['x: &a 1', /锚点/],
    ['x: *missing', /别名/],
    ['a: &a [1,2]\nb: &b [*a,*a,*a]\nc: [*b,*b,*b]', /锚点/],
    ['x: {<<: {a: 1}}', /合并键/],
    ['x: !custom {}', /标签/],
    ['x: !!timestamp 2026-01-01', /标签/],
    ['x: !!binary QQ==', /标签/],
    ['%UNKNOWN foo\n---\nx: 1', /警告/],
    ['%YAML 1.1\n---\nx: yes', /1\.2/],
    ['x: 1\n---\nx: 2', /单文档/],
    ['# 空', /文档/],
    ['x: [', /语法/],
    ...['.inf', '-.Inf', '.NaN', '1e999'].map(n => ['x: ' + n, /非有限/]),
    ...['__proto__', 'constructor', 'prototype'].map(key => [
      `x: [{${key}: {polluted: true}}]`,
      /原型键/
    ])
  ])
    assert.throws(() => parse(source), reason, source);
  assert.equal(Object.prototype.polluted, undefined);
});

test('契约 YAML 按 UTF-8 字节、根起层数和含键节点数限制输入', () => {
  const full = 'a # ' + '界'.repeat((1048576 - 4) / 3);
  assert.equal(parse(full), 'a');
  assert.throws(() => parse(full + 'x'), /1048576/);
  const nested = n => '['.repeat(n) + '0' + ']'.repeat(n);
  assert.doesNotThrow(() => parse(nested(63)));
  assert.throws(() => parse(nested(64)), /64/);
  const many = n => 'a: [' + '0,'.repeat(n) + ']';
  assert.equal(parse(many(49997)).a.length, 49997);
  assert.throws(() => parse(many(49998)), /50000/);
});
