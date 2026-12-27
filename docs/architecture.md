# 分层与注册

[server](../src/server.js) 加载配置、创建日志和可选连接、恢复撤销状态、监听并处理退出。[buildApp](../src/app.js) 接收实例并装配校验、错误、日志与路由，不建全局池。测试可注入替身。共享能力放在 [lib](../src/lib/)，不反向依赖业务域。

| 模式     | /health/*、/hello 和普通业务路由 | authorizations 和 user |
| -------- | -------------------------------- | ---------------------- |
| disabled | 注册                             | 不注册                 |
| verify   | 注册                             | 不注册                 |
| full     | 注册                             | 注册                   |

普通业务路由必须在 full 分支之外注册。GET /hello 是后端自有示例，带 `contract: false`。只有它和两个 GET 探针可豁免，普通接口禁止照抄。

## 一个域一个路由文件

[总入口](../src/routes/index.js) 显式导入和调用注册函数，不堆接口、不扫描文件。

`src/routes/<域>.js` 绑定方法、路径、请求 Schema、必要的 serialization 和限制、config.operationId、config.scope 及唯一 handler。对应 `src/api/<域>/` 放四件套。

- schemas.js 分开导出请求和测试响应声明。
- controller.js 负责身份、提取参数、构造上下文和 HTTP 输出。
- service.js 编排规则、归属、事务与跨域调用。[accounts](../src/api/user/accounts.js) 是账号服务的独立公开入口，避免服务间循环依赖。
- model.js 接收池或事务连接，执行参数化 SQL，返回行或结果，不解释身份和 HTTP 状态。

## 命名映射

操作名全局唯一，用小驼峰。controller 与 service 通常同名，model 按数据动作命名。下表展示链路，完整清单由[实际注册](../scripts/contract/routes.js)取得。

| 方法与 URL                        | operationId    | controller     | service        | model 示例            |
| --------------------------------- | -------------- | -------------- | -------------- | --------------------- |
| GET /hello                        | hello          | hello          | hello          | hello.greeting        |
| GET /user                         | current        | current        | current        | user.profile          |
| PUT /user/password                | changePassword | changePassword | changePassword | user.setPassword      |
| POST /authorizations              | login          | login          | login          | authorizations.insert |
| PUT /authorizations/:auth_uuid    | refresh        | refresh        | refresh        | authorizations.rotate |
| DELETE /authorizations/:auth_uuid | logout         | logout         | logout         | authorizations.retire |

[ESLint](../eslint.config.js) 限制跨层导入。结构检查核对域文件与注册，契约检查从 Fastify 收集操作。事务连接是否贯穿调用链、权限是否覆盖全部目标仍需审查与集成测试。
