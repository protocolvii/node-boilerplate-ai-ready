import assert from 'node:assert/strict';
import { parsers } from 'prettier/plugins/babel';
// YAML 1.2 的 JSON 子集。JSON.parse 会静默覆盖重复键，另检查语法树。
export function parse(text) {
  const result = JSON.parse(text);
  function unique(node) {
    if (node.type === 'ArrayExpression') node.elements.forEach(unique);
    if (node.type !== 'ObjectExpression') return;
    const keys = new Set();
    for (const { key, value } of node.properties) {
      assert.ok(!keys.has(key.value), '重复键 ' + key.value);
      keys.add(key.value);
      unique(value);
    }
  }
  unique(parsers.json.parse(text).node);
  return result;
}
