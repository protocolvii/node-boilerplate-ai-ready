# Node.js 后端脚手架

使用原生 JavaScript ESM、Fastify 5 和 PostgreSQL 19。当前 HTTP 接口只有存活检查，无需外部契约。

## 本地启动

准备 Node.js 22.23.2、npm、Docker Compose 和[独立安装的 dbmate 2.39.0](docs/database.md)。在仓库根目录运行以下命令。

```sh
npm ci
npm run dev:setup
npm run deps:up
npm run db:migrate
npm run dev
```

开发模式显式加载 `.env.local` 并监听源码变化。另开终端执行 `curl http://127.0.0.1:3000/health/live`，预期 HTTP 200 和 `{"status":"ok"}`。按 Ctrl+C 关闭服务，再用 `npm run deps:down` 停止依赖并保留数据。

只验证存活时可省略整组 DB 配置，执行 `APP__HOST=127.0.0.1 APP__PORT=3000 npm start`。地址和端口必填，端口范围为 1–65535，仅测试环境允许 0。配置清单见 [.env.example](.env.example)。

## 数据库

用 `npm run db:new -- <小写名称>` 新建迁移，编写 SQL 后运行 `npm run db:migrate`。用 `npm run db:status` 查看状态，`npm run db:dump` 显式导出，`npm run check:migrations` 校验版本和文件。回退、端口冲突处理及测试保护见[数据库约定](docs/database.md)。

## 验证

- `npm run check` 检查代码和格式，`npm run format` 写入格式修正。
- `npm test` 运行全部快速测试，也可分别运行 `npm run test:unit` 和 `npm run test:http`。
- `npm run test:coverage` 检查覆盖率门槛和源文件清单。
- `npm run test:integration` 串行运行真实数据库测试，`npm run test:db:reset` 迁移并清理测试业务数据。两者独立启动测试依赖，无需开发环境文件。
- `npm run verify` 包含静态检查、快速测试、覆盖率和集成测试。CI 准备 Git 历史、Docker 和 dbmate 后执行 `npm ci && CI=1 MIGRATIONS_BASE=<上次发布提交> npm run verify`，首次发布可省略 MIGRATIONS_BASE。

## 请求校验与错误

请求按本地 JSON Schema 2020-12 严格校验，失败仅返回 `{errcode, errmsg}`。见[校验约定](docs/validation.md)与[示例域](test/fixtures/sample/schemas.js)。`npm run error-codes:check` 核对本地系统码登记与运行时定义，已包含在 `npm run check` 中。

## 日志

用 `curl -i http://127.0.0.1:3000/health/live` 查看 X-Request-Id。默认开发日志见 `logs/development/worker-0/current.log`。[日志约定](docs/logging.md)说明查看、清理与部署隔离。用 `npm run test:smoke` 验证请求终态、滚动与退出刷新。
