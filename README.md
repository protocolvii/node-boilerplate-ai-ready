# Node.js 后端脚手架

使用原生 JavaScript ESM 和 Fastify 5。当前提供独立启动和存活检查，无需数据库、缓存或契约文件。

## 本地启动

使用 Node.js 22.23.2 和 npm。在仓库根目录首次运行以下命令，已有本地配置时跳过复制。

```sh
npm ci
cp .env.example .env.local
set -a
. ./.env.local
set +a
npm run dev
```

开发模式会监听源码变化。另开终端执行 `curl http://127.0.0.1:3000/health/live`，预期 HTTP 200 和 `{"status":"ok"}`。按 Ctrl+C 关闭服务。

普通启动可直接注入环境变量，如 `APP__HOST=127.0.0.1 APP__PORT=3000 npm start`。地址和端口必填，端口范围为 1–65535。仅测试环境允许端口 0。可选限制及默认值见 [.env.example](.env.example)。程序只读环境变量，不自动加载文件。

## 验证

- `npm run check` 检查代码和格式，`npm run format` 写入格式修正。
- `npm test` 运行全部快速测试，也可分别运行 `npm run test:unit` 和 `npm run test:http`。
- `npm run test:coverage` 检查覆盖率门槛和源文件清单。
- `npm run verify` 串起以上全部检查，供任意持续集成平台调用（仓库不绑定具体平台）：在 Node.js 22.23.2 执行 `npm ci && npm run verify`，另可用 22.13.0 复核最低版本。

## 请求校验与错误

请求按本地 JSON Schema 2020-12 严格校验，失败仅返回 `{errcode, errmsg}`。见[校验约定](docs/validation.md)与[示例域](test/fixtures/sample/schemas.js)。`npm run error-codes:check` 核对本地系统码登记与运行时定义，已包含在 `npm run check` 中。

## 日志

用 `curl -i http://127.0.0.1:3000/health/live` 查看 X-Request-Id。默认开发日志见 `logs/development/worker-0/current.log`。[日志约定](docs/logging.md)说明查看、清理与部署隔离。用 `npm run test:smoke` 验证请求终态、滚动与退出刷新。
