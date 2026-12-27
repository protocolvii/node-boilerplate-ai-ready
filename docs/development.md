# 从空工作区到业务模块

## 项目初始化

复制模板没有 Git 历史时，在项目根目录执行 `git init`，核对原始迁移，按文件暂存干净的模板，检查 `git diff --cached` 排除秘密和本地配置。由负责人确认后手动执行 `git commit -m "建立项目基线"`，禁止自动提交。已有历史沿用 HEAD，或获取可信发布提交并设置 MIGRATIONS_BASE。缺少可读基线时迁移检查失败。

新建、复制或首次接手时按 [project-init](../.agents/skills/project-init/SKILL.md) 核对 [README](../README.md)、[决策记录](../DECISIONS.md)、现有角色声明和本地配置。向项目负责人确认[表归属](../db/ownership.js)（独立或共享）及以下两项独立选择，将结论和理由记入决策记录。未定项标明待确认，已有记录与实际状态冲突时先核实，不覆盖已有声明或配置。

### 契约归属

安装依赖后运行 `npm run contract:inspect`。在项目 README 标明归属、维护者和文档入口，最迟在首个正式业务接口开发前确认归属。

- **无契约**。未接入且归属未定时默认保持无契约，不猜测上下游，不创建 contracts/CONTRACT.yaml。
- **origin**。确认是独立后端项目、由本仓维护契约后，运行 `npm run contract:init` 创建草稿，在 contracts/CONTRACT.yaml 填写实际 source。
- **upstream**。确认已有外部权威契约后，按[同步流程](contract-development.md)运行 `npm run contract:sync -- <源仓库> <commit>`。使用已核实的本地源仓库路径和完整的 40 位提交号，源提交须声明 origin。

无契约与 origin 可双向切换。初始化不会覆盖已有声明或草稿。确认退出 origin 后，移除 contracts/CONTRACT.yaml，并将 openapi.yaml、modules/ 和 examples/ 移出 contracts/，保留 error-codes.yaml。仅删除声明会因残留契约文件而检查失败。

同步命令禁止直接用 upstream 覆盖 origin。已有 upstream 只能从同一来源重新同步，基线检查禁止更换来源或移除只读角色。确需迁移时按[移交流程](contract-development.md)单独审批并保留原基线，不得手改声明、快照或锁绕过检查。

### 鉴权模式

按[鉴权说明](authentication.md)确认服务职责。将确认的 `AUTH__MODE` 写入 `.env.local`，再运行 `npm run dev:setup` 补齐配置。新工作区未指定模式时，初始化脚本会写入 `full`。决策记录只写模式和理由，不提交本地配置或凭据。

- `disabled` 无登录，不启动鉴权用的 Redis。
- `verify` 用于外挂服务，只校验已有令牌，需要签发方的两把密钥和同一 Redis。
- `full` 由本服务提供登录、令牌签发和撤销，需要 Redis，首次使用时初始化管理员。

省略 `AUTH__MODE` 时，[配置解析](configuration.md)在存在任意 `AUTH__` 或 `REDIS__` 配置项时推断为 `full`，两类都没有时推断为 `disabled`。接手时仍需确认实际需求。

确认 AUTH__MODE、契约和表归属后，运行 `npm ci`，写入 .env.local，依次执行 `npm run dev:setup`、`npm run deps:up`、`npm run db:migrate`、`npm run dev`。脚本默认 full 不代替确认。共享模式迁移前按[数据库约定](database.md)检查外部基线。

## 只读分析

从目标源码、测试和决策记录核对现状。无需初始化、启动服务或迁移，不写文件或开发记录。

## 已有项目开发

1. 先检查 `git status --short`。按任务启动所需依赖，涉及数据库才核对实例及 `npm run db:status`，按需应用已批准迁移。需要联调才启动服务并检查存活与请求标识。
2. 查看[未决事项](decisions/OPEN.md)和[实现记录](impl/)。运行 `npm run contract:inspect`，按[契约角色](contract-development.md)确定可写范围。无契约时从已确认需求提取成功、失败和副作用各一例。
3. 按[接口规范](api-conventions.md)列出方法、路径、操作名、身份、归属、字段、排序和错误。优先扩展同一业务域。需要改表时先按[迁移模板](templates/migration.md)核对授权和旧数据。
4. 跟随[可运行示例](templates/module.md)完成域内四件套。每域单独一个路由文件，在[总入口](../src/routes/index.js)显式调用注册函数。普通业务路由在 full 分支之外注册。检查失败分支没有越权写入、敏感日志或多余响应字段。
5. 按[测试分层](testing.md)补例。局部运行 `npm run test:http` 和相应单测，涉及 SQL 时跑 `npm run test:integration`。同步错误码、已授权的契约资料与[实现记录](templates/implementation.md)。契约变更另跑 `npm run test:contract`。
6. 跑 `npm run verify`，检查 `git diff --check` 和新增文件，排除秘密和无关格式改动。按[记录模板](templates/devlog.md)留下依据、风险和下一步。停止自己启动的服务，独占的开发依赖可用 `npm run deps:down` 停止。

## 本仓维护契约（origin）

确认本仓是唯一源后，在未接入的工作区运行 `npm run contract:init` 并填写来源。按 operationId 手写 OpenAPI、业务规则和验收例子，再开发路由、实现与测试。一次变更交付契约和接口文档，在实现记录引用对应版本。

## 已有外部契约（upstream）

先确认外部仓库是唯一源，按[同步流程](contract-development.md)核实提交并接收。按差异补本地实现、测试与文档引用。规则有误时回源修订后重同步。项目码变化要运行 `npm run error-codes:generate`。两种流程合入前均运行 `npm run contract:check`、`npm run test:contract` 和 `npm run verify`。
