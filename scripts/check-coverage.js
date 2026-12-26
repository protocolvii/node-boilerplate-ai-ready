import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// 内置覆盖率只统计已加载文件，另行核对完整源文件清单。
const report = readFileSync('coverage.lcov', 'utf8');
const covered = new Set([...report.matchAll(/^SF:(.+)$/gm)].map(match => resolve(match[1])));
const missing = readdirSync('src', { recursive: true }).filter(
  file => file.endsWith('.js') && !covered.has(resolve('src', file))
);
if (missing.length) throw new Error('覆盖率报告遗漏源文件：' + missing.join('、'));
