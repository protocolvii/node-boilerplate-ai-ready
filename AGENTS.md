# 开发约定

独立后端脚手架，使用 Node.js 22、纯 JavaScript、原生 ESM 和 Fastify。契约可选，运行时不读契约。内置存活检查、鉴权和当前用户模块。

## 按任务阅读

- 启动和退出先看 [README](README.md)、`src/server.js` 和 `src/app.js`。只有入口负责监听和进程信号。
- 配置先看 `.env.example`、`src/config.js` 和 `test/unit/config.test.js`。新增键同步更新清单和测试。
- 数据库先读 [数据库约定](docs/database.md)、`scripts/test-db.js` 和 `test/helpers/database.js`。新增业务表同步登记清表清单。用 `npm run test:integration` 串行验证。
- 鉴权先读 [鉴权说明](docs/authentication.md)、src/lib/auth/ 和 test/integration/auth.test.js。受保护 controller 首行显式鉴权，跨域通过公开 service 调用（含 user/accounts.js）。不得绕过黑名单或记录凭据。项目码修改后运行 npm run error-codes:generate。
- 接口从 `src/routes/index.js` 和各域路由文件 `src/routes/<域>.js`（如 `authorizations.js`、`user.js`）开始。显式注册，不扫描目录；一个域一个路由文件，不把接口堆在 index。

## 硬约束

- 业务按域分层，routes → controller → service → model。controller 不写 SQL，service 不接收完整请求，model 不处理 HTTP。跨域调用公开 service。
- 请求使用本地 Schema，不隐式转换 JSON 请求体。响应 Schema 仅供测试和契约对照，禁止注册到路由。不改只读契约，不混用业务码与系统码。
- 数据库基线为 PostgreSQL、dbmate 和手写 SQL。禁止手改已发布迁移与生成的结构文件，禁止在开发库执行测试清表。
- 不提交秘密、本地环境文件或内部地址，不记录完整请求体。测试实例由创建者关闭。禁止删测、跳过用例或降低门槛来通过验收。

## 命令与交付

按 README 初始化开发配置后用 `npm run dev` 开发。提交前运行 `npm run check`、`npm test` 和 `npm run test:coverage`（或一次 `npm run verify`）。覆盖率要求行和函数各 80%，分支 70%。

基线内的局部调整直接执行。新增依赖、权限或表结构方向变更、额外成本与不可逆操作先确认，仅暂停受影响部分。未经授权不提交、推送或部署。收尾列出改动、验证结果、未验证项和待决事项。

修改请求校验或错误处理先读 [校验约定](docs/validation.md)、`src/lib/validation/`、`src/lib/error/` 和 `test/http/validation.test.js`。扩展注解和格式必须逐项登记并补正反例。

日志与请求生命周期先读 [日志约定](docs/logging.md) 和 `src/lib/logging/`。只传固定消息和选定字段，异常由统一入口记录一次。文件测试使用临时目录。

契约文件统一用 scripts/contract/parse.js 解析 YAML 1.2 Core Schema，限单文档、唯一字符串键和 JSON 兼容数据。遵守契约开发文档中的禁用特性和资源上限，禁止将 YAML 依赖引入运行时。

接收或维护契约先读 [契约开发](docs/contract-development.md) 和 contracts/README.md。整仓只声明一个角色。先运行 npm run contract:inspect，核对来源、版本、冻结范围和操作差异。禁止手改 upstream 或自动冻结。业务路由按域声明 operationId 和 scope，新增验收用例独立准备数据并断言副作用。运行 npm run test:contract 和 npm run verify，未接入或草稿不得报告正式验收通过。
