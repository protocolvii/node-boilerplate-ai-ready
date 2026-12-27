# Node.js 后端脚手架

使用原生 JavaScript ESM、Fastify 5 和 PostgreSQL 19。内置存活检查、双令牌鉴权和当前用户接口，无需外部契约。

## 本地启动

复制模板没有 Git 历史时，在项目根目录执行 `git init`，核对原始迁移，按文件暂存干净的模板，检查 `git diff --cached` 排除秘密和本地配置。由负责人确认后手动执行 `git commit -m "建立项目基线"`，禁止自动提交。已有历史沿用 HEAD，或获取可信发布提交并设置 MIGRATIONS_BASE。缺少可读基线时迁移检查失败。

准备 Node.js 22.23.2、npm、Docker Compose 和[独立安装的 dbmate 2.39.0](docs/database.md)。新建或接手项目时，按 [project-init](.agents/skills/project-init/SKILL.md) 和[项目初始化](docs/development.md#项目初始化)确认 AUTH__MODE、契约和表归属，先把确认的 AUTH__MODE 写入 .env.local，再在根目录执行以下命令。dev:setup 缺省写入 full 只是脚本行为。

```sh
npm ci
npm run dev:setup
npm run deps:up
npm run db:migrate
npm run dev
```

full 的依赖包括 PostgreSQL 和 auth profile 的 Redis 8.12.2。首次使用请按[鉴权说明](docs/authentication.md)通过标准输入执行 `npm run admin:init -- <用户名>`。升级已有工作区需重新运行 dev:setup 补齐密钥文件配置。

外挂服务先配置[表归属和外部基线](docs/database.md)，再在 .env.local 设置 `AUTH__MODE=verify`，使用签发服务的密钥和 Redis。无需令牌时设 `AUTH__MODE=disabled`。这两档都不初始化管理员。归属和鉴权可独立选择。

开发模式显式加载 `.env.local` 并监听源码变化。另开终端执行 `curl http://127.0.0.1:3000/health/live`，预期 HTTP 200 和 `{"status":"ok"}`。按 Ctrl+C 关闭服务，再用 `npm run deps:down` 停止依赖并保留数据。

只验证存活时可省略全部 DB__、REDIS__ 和 AUTH__ 配置，执行 `APP__HOST=127.0.0.1 APP__PORT=3000 npm start`。地址和端口必填，端口范围为 1–65535，仅测试环境允许 0。配置清单见 [.env.example](.env.example)。

## 数据库

用 `npm run db:new -- <小写名称>` 新建迁移，编写 SQL 后运行 `npm run db:migrate`。用 `npm run db:status` 查看状态，`npm run db:dump` 显式导出，`npm run check:migrations` 校验版本和文件。回退、端口冲突处理及测试保护见[数据库约定](docs/database.md)。

## 验证

- `npm run check` 检查代码、格式、文档、模块结构、错误码、迁移与契约，`npm run format` 写入格式修正。
- `npm test` 运行全部快速测试，也可分别运行 `npm run test:unit` 和 `npm run test:http`。
- `npm run test:coverage` 检查覆盖率门槛和源文件清单。
- `npm run test:integration` 串行运行真实 PostgreSQL 与 Redis 测试，`npm run test:db:reset` 迁移并清理测试业务数据。两者独立启动测试依赖，无需开发环境文件。
- `npm run verify` 包含静态检查、快速测试、覆盖率和集成测试。CI 准备 Git 历史、Docker 和 dbmate，获取上次发布和合入前目标分支的提交对象。MIGRATIONS_BASE 指向上次发布提交，用于保护已发布迁移。CONTRACT_BASE 指向合入前目标分支提交，防止只读契约角色、来源或同提交快照锁漂移。示例为 `npm ci && CI=1 MIGRATIONS_BASE="$LAST_RELEASE" CONTRACT_BASE="$TARGET_SHA" npm run verify`。首次发布可省略 MIGRATIONS_BASE。CI 模式会清除专用测试卷。

## 请求校验与错误

请求按本地 JSON Schema 2020-12 严格校验，失败仅返回 `{errcode, errmsg}`。见[校验约定](docs/validation.md)与[示例域](test/fixtures/sample/schemas.js)。`npm run error-codes:check` 核对系统码及[项目错误码](docs/error-codes.md)，项目码修改后使用 `npm run error-codes:generate` 同步常量和文档。只读检查已包含在 `npm run check` 中。

## 日志

用 `curl -i http://127.0.0.1:3000/health/live` 查看 X-Request-Id。默认开发日志见 `logs/development/worker-0/current.log`。[日志约定](docs/logging.md)说明查看、清理与部署隔离。用 `npm run test:smoke` 验证请求终态、滚动与退出刷新。

## 项目初始化与契约归属

脚手架出厂无契约。初始化时选定整仓归属，最迟在首个正式业务接口开发前写入 [DECISIONS.md](DECISIONS.md)，并在项目 README 标明维护者和文档入口。接入时由 contracts/CONTRACT.yaml 声明角色、来源和版本，无需环境开关。

- **origin** 由本仓维护契约，手写 OpenAPI 并交付接口文档。
- **upstream** 由其他仓库维护契约，本仓同步指定版本的只读快照。
- **无契约** 按已确认需求和内部接口规范开发，不创建角色声明。

与配套前端脚手架协作时，团队默认由前端维护契约、后端采用 upstream；独立后端项目通常采用 origin。

### 如何开始有 OpenAPI 的项目

1. 安装依赖后运行 `npm run contract:inspect`。选择 origin 时，在未接入的项目运行 `npm run contract:init`，从[内置草稿](test/fixtures/origin/)起步。已有项目码保留，已有声明或草稿目录会阻止初始化。
2. 在 CONTRACT.yaml 填写实际 source，使 version 与 OpenAPI 的 info.version 一致。先手写新操作、规则和验收例子，再实现并补测。工具不会从路由导出 OpenAPI。选择 upstream 时跳过初始化，按[同步流程](docs/contract-development.md)接收指定提交。
3. 运行 `npm run contract:inspect`、`npm run contract:check` 和 `npm run test:contract`。草稿仅预检。交付[契约目录](contracts/README.md)和对应版本，标明冻结范围。

开发工具支持 YAML 1.2 Core Schema 的单文档契约，限字符串键和 JSON 兼容数据，兼容原有 JSON 写法。生产运行时无需 YAML 依赖。

`npm run contract:inspect` 查看角色和操作差异，`npm run contract:check` 做静态对照，`npm run test:contract` 在接入后运行真实业务验收。未接入时只检查内部规范。`npm run verify` 在两种情况下都运行 HTTP 和真实集成测试。见[契约开发](docs/contract-development.md)。

## 开始开发

先看[开发约定](AGENTS.md)和[配置清单](docs/configuration.md)。按[开发指南](docs/development.md)从[当前用户示例](docs/templates/module.md)追踪一个完整请求，再按[分层与命名](docs/architecture.md)、[接口协议](docs/api-conventions.md)扩展目标域。验证范围见[测试指南](docs/testing.md)。

用 `npm run check:docs` 检查文档引用、命令、模块结构和[五个项目 Skill](docs/skills.md)。交接时查看[实现记录](docs/impl/)、[未决事项](docs/decisions/OPEN.md)和[开发记录](docs/devlog/)。

## 部署验收

CI 在 verify 后运行 `npm run test:smoke` 和 `npm run test:smoke:image`。后者独立构建临时镜像，在专用 Compose 项目中运行真实双 worker 集群并清理。发布用 `npm run docker:build` 生成提交标签。按[部署手册](docs/deployment.md)先迁移再启动，使用 /health/live 检查存活，使用 /health/ready 决定是否切流。
