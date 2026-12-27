# 开发约定

## 项目定位与技术基线

独立后端脚手架，Node.js 22、纯 JavaScript、原生 ESM、Fastify 5、PostgreSQL、dbmate、手写 SQL。契约可选，运行时不读契约。按需选用[项目 Skill](docs/skills.md)。

## 按任务阅读

从目标源码与对应测试开始，按改动追加阅读。

| 任务               | 入口                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| 启动、退出         | [README](README.md)、[进程入口](src/server.js)、[应用构建](src/app.js)                                                             |
| 新增业务域         | [开发指南](docs/development.md)、[架构](docs/architecture.md)、[当前用户](src/api/user/)                                           |
| 修改接口           | [接口规范](docs/api-conventions.md)、[注册入口](src/routes/index.js)、对应域路由、controller、service、Schema 和测试               |
| 校验与错误处理     | [校验](docs/validation.md)、[转换](src/lib/validation/)、[错误](src/lib/error/)、[边界测试](test/http/validation.test.js)          |
| 数据库             | [数据库](docs/database.md)、[迁移](db/migrations/)、[测试入口](scripts/test-db.js)、[清表清单](test/helpers/database.js)           |
| 鉴权               | [鉴权](docs/authentication.md)、[实现](src/lib/auth/)、[身份与归属](test/unit/auth.test.js)、[集成](test/integration/auth.test.js) |
| 配置               | [配置](docs/configuration.md)、[清单](.env.example)、[解析](src/config.js)、[测试](test/unit/config.test.js)                       |
| 日志与请求生命周期 | [日志](docs/logging.md)、[实现](src/lib/logging/)、[结构](test/schemas/log.schema.json)、[脱敏测试](test/http/logging.test.js)     |
| 接收与维护契约     | [契约开发](docs/contract-development.md)、[角色与状态](contracts/README.md)，先运行 `npm run contract:inspect`                     |
| 补测、交接         | [测试](docs/testing.md)、[最近记录](docs/devlog/)、[未决事项](docs/decisions/OPEN.md)、[实现记录](docs/impl/)                      |

## 硬约束

- [project-init](.agents/skills/project-init/SKILL.md) 按[初始化](docs/development.md#项目初始化)确认 AUTH__MODE、契约与表归属，写 .env.local → dev:setup → deps:up → db:migrate → dev。脚本默认 full 不代替确认。
- 接口变更同步实现、测试、文档和已接入契约，upstream 仅回源同步。

- 一个域一个路由文件，显式注册 operationId 和 scope，不扫描目录。routes → controller → service → model。controller 不写 SQL，service 不接收完整请求，model 不处理 HTTP。跨域只调公开 service（含 [accounts](src/api/user/accounts.js)）。
- 受保护 controller 首行鉴权，不绕过黑名单。业务路由独立注册，verify 只读撤销状态，仅 full 恢复黑名单及注册账号接口。请求用本地 Schema，不隐式转换 JSON body。响应 Schema 仅供测试和契约对照。扩展格式和注解逐项登记并测正反例。
- 系统码与业务码分开。项目码修改后运行 `npm run error-codes:generate`。整仓一个契约角色，不手改 upstream 或自动冻结。契约 YAML 统一用[解析器](scripts/contract/parse.js)，遵守文档的类型和资源限制。
- 迁移前核对 `db/ownership.js`，共享库只迁移自有表，外部表只声明依赖并预检。
- 不手改已发布迁移和 [schema.sql](db/schema.sql)。独立模式新增表同步固定清单，共享模式只清 owned 和 external 测试副本，禁在开发库执行测试清表。表名按[数据库约定](docs/database.md)：单数、同领域以领域名开头，外键列用 <表名>_id。
- 只有入口监听和处理进程信号。新增配置同步清单和测试。禁止提交秘密、本地环境文件或内部地址。日志只用固定消息和选定字段，不记凭据和完整请求体，异常统一记录一次。
- 测试实例由创建者关闭，文件测试用临时目录。独立准备验收数据并断言副作用。禁止删测、跳过、自动更新快照或降低门槛过关。

## 常用命令

按 README 初始化后用 `npm run dev`。静态检查 `npm run check`，快速测试 `npm test`，真实依赖串行验证 `npm run test:integration`，提交前跑 `npm run verify`。契约变更另跑 `npm run test:contract`，未接入或草稿不得报告正式验收通过。

## 决策分级

命名、局部重构直接做。已批准基线内的实现按约定执行，必要时留记录。超出授权的新依赖、中间件、权限变化、表结构方向、额外成本与不可逆操作先提[决策请求](docs/templates/decision.md)，只暂停受影响部分。未经授权不提交、推送或部署。

## 任务收尾

列出完成的接口或能力、验证命令与结果、未验证项和阻塞。只读或纯咨询不写记录。开发完成、换人、结束会话或遇阻时追加开发记录，留下可复现入口，保持项目可启动。

## 部署镜像

改动[镜像](build/Dockerfile)、[集群模板](process.prod.json)、探针或退出流程时，按[部署手册](docs/deployment.md)追加 `npm run test:smoke`、`npm run test:smoke:image` 和 `npm run docker:build`。PM2 仅用于镜像，迁移单独执行。镜像冒烟仅操作专用 node-ai-backend-image-test-<仓库目录名>-<路径摘要> 项目。
