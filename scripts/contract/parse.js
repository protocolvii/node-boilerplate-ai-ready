import { readFileSync, statSync } from 'node:fs';
import { isAlias, isMap, isScalar, isSeq, parseDocument } from 'yaml';

export const maxBytes = 1024 * 1024;
const maxDepth = 64;
const maxNodes = 50000;
const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
const depthError = () => new Error(`契约 YAML 嵌套深度超过 ${maxDepth} 层`);

export const sizeError = () => new Error(`契约 YAML 文件超过 ${maxBytes} 字节`);
export function checkSize(bytes) {
  if (bytes > maxBytes) throw sizeError();
}

export function readYaml(path) {
  checkSize(statSync(path).size);
  return readFileSync(path, 'utf8');
}

export function parse(text) {
  checkSize(Buffer.byteLength(text));
  let doc;
  try {
    doc = parseDocument(text, {
      version: '1.2',
      schema: 'core',
      resolveKnownTags: false,
      merge: false,
      // 下方按解码后的字符串查重，避免宽映射逐对比较。
      uniqueKeys: false,
      prettyErrors: false
    });
  } catch (error) {
    if (error instanceof RangeError) throw depthError();
    throw error;
  }
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue?.code === 'MULTIPLE_DOCS') throw new Error('契约 YAML 只允许单文档');
  if (issue) {
    const reason = issue.code === 'TAG_RESOLVE_FAILED' ? '禁止非核心标签' : '语法错误或警告';
    throw new Error(`契约 YAML ${reason}（偏移 ${issue.pos[0]}）：${issue.message}`);
  }
  if (doc.directives.yaml.version !== '1.2') throw new Error('契约仅支持 YAML 1.2');
  if (!doc.contents) throw new Error('契约 YAML 缺少文档内容');

  // 直接遍历语法树构造 JSON 数据，永不展开别名。
  let count = 0;
  function convert(node, depth) {
    if (++count > maxNodes) throw new Error(`契约 YAML 节点数超过 ${maxNodes}`);
    if (depth > maxDepth) throw depthError();
    if (node === null || node === undefined) return null;
    if (isAlias(node) || node.anchor) throw new Error('契约 YAML 禁止锚点和别名');
    if (isScalar(node)) {
      const { value } = node;
      if (typeof value === 'number' && !Number.isFinite(value))
        throw new Error('契约 YAML 禁止非有限数字');
      if (value === null || ['string', 'boolean', 'number'].includes(typeof value)) return value;
    }
    if (isSeq(node)) return node.items.map(item => convert(item, depth + 1));
    if (isMap(node)) {
      const result = {};
      for (const pair of node.items) {
        const key = convert(pair.key, depth + 1);
        if (typeof key !== 'string') throw new Error('契约 YAML 仅允许字符串键');
        if (key === '<<') throw new Error('契约 YAML 禁止 << 合并键');
        if (forbidden.has(key)) throw new Error('契约 YAML 禁止原型键 ' + key);
        if (Object.hasOwn(result, key)) throw new Error('契约 YAML 重复键 ' + key);
        result[key] = convert(pair.value, depth + 1);
      }
      return result;
    }
    throw new Error('契约 YAML 仅允许 JSON 兼容数据');
  }
  return convert(doc.contents, 1);
}
