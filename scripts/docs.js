import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { parsers } from 'prettier/plugins/markdown';
import { parse } from 'yaml';

export function checkSkill(name, source) {
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  assert.ok(match, name + ' 缺少 frontmatter');
  const meta = parse(match[1]);
  assert.equal(meta.name, name);
  assert.match(meta.description, /.+不用于.+/);
  assert.match(match[2].trim(), /^先读\[.+?\]\(\.\.\/\.\.\/\.\.\/AGENTS\.md\)/);
  for (const title of ['输入检查', '执行步骤', '验证', '交付'])
    assert.ok(match[2].split(/\r?\n/).includes('## ' + title), name + ' 缺少 ' + title);
}

function* walk(node) {
  yield node;
  for (const child of node.children ?? []) yield* walk(child);
}

function markdown(file) {
  return [...walk(parsers.markdown.parse(readFileSync(file, 'utf8')))];
}

function anchors(file) {
  const ids = new Set();
  for (const node of markdown(file)) {
    if (node.type !== 'heading') continue;
    const base = [...walk(node)]
      .map(n => n.value ?? '')
      .join('')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_ -]/gu, '')
      .replaceAll(' ', '-');
    let id = base;
    for (let i = 1; ids.has(id); i++) id = base + '-' + i;
    ids.add(id);
  }
  return ids;
}

export function checkMarkdown(file, scripts, root = process.cwd()) {
  for (const node of markdown(file)) {
    const at = file + ':' + node.position?.start.line + ' ';
    if (['link', 'image', 'definition'].includes(node.type)) {
      if (/^(https?:|mailto:|\/\/)/i.test(node.url)) continue;
      const [path, hash] = node.url.split('#');
      const target = path
        ? resolve(dirname(file), decodeURIComponent(path.split('?')[0]))
        : resolve(file);
      const local = relative(root, target);
      assert.ok(!isAbsolute(local) && !local.startsWith('..') && existsSync(target), at + node.url);
      if (hash && target.endsWith('.md'))
        assert.ok(anchors(target).has(decodeURIComponent(hash)), at + node.url);
    }
    const value = node.value ?? '';
    for (const [, cmd] of value.matchAll(/\bnpm\s+run\s+([\w:.-]+)/g))
      assert.ok(Object.hasOwn(scripts, cmd), at + '未知命令 ' + cmd);
    if (node.type === 'code' || node.type === 'inlineCode') {
      for (const [, path] of value.matchAll(
        /(?:^|\s)((?:src|scripts|test|db|docs|contracts)\/[\w./-]+\.(?:js|json|md|yaml|sql))(?=\s|$)/g
      ))
        assert.ok(existsSync(resolve(root, path)), at + path);
    }
    if (
      node.type === 'inlineCode' &&
      /^(src|scripts|docs|contracts|test|db|\.agents)\/[^<>\s*]+$/.test(value)
    )
      assert.ok(existsSync(resolve(root, value)), at + value);
  }
}
