import { testProject } from '../../scripts/test-project.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPool, transaction } from '../../src/lib/db/index.js';

test('回滚也失败时丢弃连接并保留两个异常', async () => {
  const failure = new Error('业务失败');
  const rollback = new Error('连接断开');
  let discarded;
  const client = {
    async query(sql) {
      if (sql === 'ROLLBACK') throw rollback;
    },
    release(value) {
      discarded = value;
    }
  };
  await assert.rejects(
    transaction({ connect: async () => client }, () => {
      throw failure;
    }),
    error => {
      assert.deepEqual(error.errors, [failure, rollback]);
      return true;
    }
  );
  assert.equal(discarded, true);
});

test('拒绝缺失配置，空闲连接错误交由日志处理', async t => {
  assert.throws(() => createPool(), /配置/);
  const error = t.mock.fn();
  const pool = createPool({ host: '127.0.0.1' }, { error });
  t.after(() => pool.end());
  pool.emit('error', new Error());
  assert.equal(error.mock.callCount(), 1);
});

test('同名仓库按规范化绝对路径隔离测试项目', () => {
  const project = path => testProject('node-ai-backend-test', path);
  assert.match(project('/a/App'), /^node-ai-backend-test-app-[a-f0-9]{8}$/);
  assert.notEqual(project('/a/App'), project('/b/App'));
  assert.equal(project('/a/App'), project('/a/tmp/../App/'));
});
