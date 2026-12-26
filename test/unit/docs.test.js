import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkMarkdown, checkSkill } from '../../scripts/docs.js';

test('指南检查本地引用、锚点与脚本名称', t => {
  const root = mkdtempSync(join(tmpdir(), 'guide-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'guide.md');
  const check = body => {
    writeFileSync(file, body);
    checkMarkdown(file, { check: 'ok' }, root);
  };
  check('# 文档 YAML\n[说明](#文档-yaml) `npm run check` [外部](https://example.org)');
  for (const invalid of [
    '[坏链](gone.md)',
    '[标题](#gone)',
    '`src/missing.js`',
    '`node --test test/missing.js`',
    'npm run check:missing'
  ])
    assert.throws(() => check(invalid), /guide.md:1/);
});

test('Skill 入口、名称、适用边界和交付章节不可缺失', () => {
  const source = readFileSync('.agents/skills/devlog/SKILL.md', 'utf8');
  checkSkill('devlog', source);
  for (const part of ['name: devlog', '不用于', 'AGENTS.md', '## 交付'])
    assert.throws(() => checkSkill('devlog', source.replace(part, '')));
});
