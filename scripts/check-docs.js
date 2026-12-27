import assert from 'node:assert/strict';
import { globSync, readdirSync, readFileSync, statSync } from 'node:fs';
import pkg from '../package.json' with { type: 'json' };
import { checkMarkdown, checkSkill } from './docs.js';
import { buildApp } from '../src/app.js';
import { config } from '../test/helpers/auth.js';

const skills = ['add-migration', 'contract-sync', 'create-module', 'devlog', 'project-init'];
assert.deepEqual(readdirSync('.agents/skills').sort(), skills);
for (const name of skills) {
  const dir = '.agents/skills/' + name;
  assert.deepEqual(readdirSync(dir), ['SKILL.md']);
  checkSkill(name, readFileSync(dir + '/SKILL.md', 'utf8'));
}

const files = [
  'README.md',
  'AGENTS.md',
  'DECISIONS.md',
  'contracts/README.md',
  ...globSync('docs/**/*.md'),
  ...globSync('.agents/skills/*/SKILL.md')
];
for (const file of files) checkMarkdown(file, pkg.scripts);

const domains = readdirSync('src/api', { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort();
const routes = globSync('src/routes/*.js').filter(
  f => !['src/routes/index.js', 'src/routes/health.js'].includes(f)
);
assert.deepEqual(routes.sort(), domains.map(d => 'src/routes/' + d + '.js').sort());
// 直接收集实际注册的 handler；契约清单会排除健康探针和 contract:false 的后端自有端点。
const app = buildApp({ config: config() });
const handlers = new Set();
app.addHook('onRoute', ({ handler }) => handlers.add(handler));
await app.ready();
await app.close();
for (const domain of domains) {
  const dir = 'src/api/' + domain;
  for (const file of ['controller', 'service', 'model', 'schemas'])
    assert.ok(statSync(dir + '/' + file + '.js').isFile(), dir + '/' + file);
  const controller = await import('../' + dir + '/controller.js');
  assert.ok(
    Object.values(controller).some(fn => handlers.has(fn)),
    domain + ' 未注册到实际路由'
  );
}
process.stdout.write(
  '已检查 ' +
    files.length +
    ' 份文档、' +
    skills.length +
    ' 个 Skill、' +
    domains.length +
    ' 个业务域\n'
);
