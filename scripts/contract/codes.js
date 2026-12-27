import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import system from '../../docs/system-error-codes.json' with { type: 'json' };

export function checkProject(project, previous = {}) {
  const issues = [];
  const used = new Map(system.map(row => [row.errcode, row.key]));
  for (const table of [previous, project])
    assert.ok(table && typeof table === 'object' && !Array.isArray(table), '项目码须为映射');
  for (const [key, row] of Object.entries(previous)) {
    if (!Object.hasOwn(project, key)) issues.push('删除 ' + key + ' ' + row.errcode);
    else if (!isDeepStrictEqual(row, project[key]))
      issues.push(
        '改义或改号 ' + key + ' ' + JSON.stringify(row) + ' → ' + JSON.stringify(project[key])
      );
    used.set(row.errcode, key);
  }
  for (const [key, row] of Object.entries(project)) {
    const { errcode, http, message } = row ?? {};
    if (!/^[A-Z][A-Z_]+$/.test(key) || system.some(item => item.key === key))
      issues.push('名称无效或与系统码重复 ' + key);
    if (!Number.isInteger(errcode) || (errcode >= 400000 && errcode <= 400999))
      issues.push('号码无效或保留 ' + key + ' ' + errcode);
    if (used.has(errcode) && used.get(errcode) !== key)
      issues.push('号码重复 ' + errcode + ' ' + used.get(errcode) + ' / ' + key);
    used.set(errcode, key);
    if (
      !Number.isInteger(http) ||
      http < 400 ||
      http >= 500 ||
      typeof message !== 'string' ||
      !message.trim()
    )
      issues.push('状态或含义无效 ' + key);
  }
  assert.ok(!issues.length, ['项目码冲突，请在唯一源协调', ...issues].join('\n'));
}
