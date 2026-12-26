import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../../src/app.js';
import { AppError } from '../../src/lib/error/index.js';
import { lookup, body } from '../fixtures/sample/schemas.js';

async function routes(app) {
  app.get('/get/:id', lookup, async r => ({
    id: r.params.id,
    flag: r.headers['x-test'],
    text: r.headers['x-text'],
    ...r.query
  }));
  app.post('/save', { schema: { body } }, async r => r.body);
  app.get('/fail', async () => {
    throw Object.assign(new Error('SELECT password /tmp/secret'), { statusCode: 404 });
  });
  app.get('/business', async () => {
    throw new AppError({ errcode: 100001, http: 409, message: '名称已存在' });
  });
}
function fixture(t) {
  const app = buildApp({ config: { app: { bodyLimit: 128 } }, routes });
  t.after(() => app.close());
  return app;
}
async function check(app, input, errcode, status = 400, errmsg) {
  const res = await app.inject(input);
  assert.equal(res.statusCode, status, res.body);
  assert.deepEqual(res.json(), { errcode, errmsg: errmsg ?? res.json().errmsg });
  assert.match(res.json().errmsg, /^[\u4e00-\u9fff JSON]+$/);
}

test('按声明转换，保留原始字符串及其他请求头', async t => {
  const app = fixture(t);
  const res = await app.inject({
    url: '/get/-2?page=0&enabled=false&ids=1&ids=2&csv=2,-3&filter[name]=+a+&filter[age]=3',
    headers: { 'x-test': 'true', 'x-text': '02' }
  });
  assert.deepEqual(res.json(), {
    id: -2,
    page: 0,
    enabled: false,
    ids: [1, 2],
    csv: [2, -3],
    filter: { name: ' a ', age: 3 },
    flag: true,
    text: '02'
  });
  assert.deepEqual((await app.inject('/get/1?ids=0')).json(), { id: 1, ids: [0] });
  await check(app, { url: '/get/1', headers: { 'x-test': '1' } }, 400002);
  await check(app, { url: '/get/1', headers: { 'x-name': ['a', 'b'] } }, 400002);
  await check(app, '/get/02', 400002);
  await check(app, '/get/%ZZ', 400010);
});

test('拒绝非法标量、数组、重复和危险结构', async t => {
  const app = fixture(t);
  for (const value of ['02', '2.0', '', '2abc', '9007199254740992', '+2', '1e2', '1&page=1'])
    await check(app, '/get/1?page=' + value, 400002, 400, '页码类型不正确');
  for (const pair of [
    'enabled=1',
    'enabled=0',
    'enabled=TRUE',
    'enabled=',
    'ids=1,2',
    'ids=x',
    'csv=1&csv=2',
    'csv=1,',
    'filter[name]=a&filter[name]=b'
  ])
    await check(app, '/get/1?' + pair, 400002);
  for (const key of [
    'a[b][c]',
    'ids[]',
    'ids[0]',
    'a.b',
    'filter=x&filter[a]',
    '__proto__',
    'filter%5Bconstructor%5D',
    'toString',
    'prototype',
    '%FF'
  ])
    await check(app, '/get/1?' + key + '=1', 400010);
  await check(app, '/get/1?other=1', 400009);
});

test('解析上限不截断，解析异常后实例继续服务', async t => {
  const app = fixture(t);
  const repeat = Array(50).fill('ids=1').join('&');
  for (const query of [
    repeat + '&ids=2',
    Array(101).fill('x=1').join('&'),
    'csv=' + Array(51).fill(1).join(','),
    'x='.padEnd(8193, 'a')
  ])
    await check(app, '/get/1?' + query, 400005);
  assert.equal((await app.inject('/get/1?' + repeat)).json().ids.length, 50);
});

test('请求体不补值、不转换，必填非空与长度分开', async t => {
  const app = fixture(t);
  const post = payload => ({ method: 'POST', url: '/save', payload });
  for (const payload of [
    { name: '  ' },
    { name: '张三', age: 0, enabled: false, email: 'a@example.org' }
  ])
    assert.deepEqual((await app.inject(post(payload))).json(), payload);
  for (const [payload, code, msg] of [
    [{}, 400001, '名称不能为空'],
    [{ name: '' }, 400001, '名称不能为空'],
    [{ name: null }, 400002],
    [{ name: 'a' }, 400005],
    [{ name: 'ok', note: '' }, 400005],
    [{ name: 'ok', email: 'x' }, 400004, '用户邮箱格式不正确'],
    [{ name: 'ok', age: -1 }, 400003],
    [{ name: 'ok', age: '2' }, 400002],
    [{ name: 'ok', enabled: 'true' }, 400002],
    [{ name: 'ok', extra: true }, 400009]
  ])
    await check(app, post(payload), code, 400, msg);
});

test('框架异常和业务失败只返回安全的两个字段', async t => {
  const app = fixture(t);
  const post = (payload, type = 'application/json') => ({
    method: 'POST',
    url: '/save',
    headers: { 'content-type': type },
    payload
  });
  await check(app, { method: 'POST', url: '/save' }, 400001);
  await check(app, post(''), 400001);
  await check(app, post('null'), 400002);
  await check(app, post('{'), 400006);
  await check(app, post('x'.repeat(129)), 400011, 413);
  await check(app, post('abc', 'text/plain'), 400012, 415);
  await check(app, '/missing', 400007, 404);
  await check(app, '/fail', 400008, 500, '服务端内部错误');
  await check(app, '/business', 100001, 409, '名称已存在');
});
