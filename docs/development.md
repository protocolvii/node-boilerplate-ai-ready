# 从空工作区到业务模块

1. 按 [README](../README.md) 安装工具、初始化配置、启动依赖并迁移。启动服务，核对存活响应与请求标识。需要登录时按[鉴权说明](authentication.md)初始化管理员。已有工作区先检查 `git status --short` 和 `npm run db:status`。
2. 查看[未决事项](decisions/OPEN.md)和[实现记录](impl/)。运行 `npm run contract:inspect`，按[契约角色](contract-development.md)确定可写范围。无契约时从已确认需求提取成功、失败和副作用各一例。
3. 按[接口规范](api-conventions.md)列出方法、路径、操作名、身份、归属、字段、排序和错误。优先扩展同一业务域。需要改表时先按[迁移模板](templates/migration.md)核对授权和旧数据。
4. 跟随[可运行示例](templates/module.md)完成域内四件套。每域单独一个路由文件，在[总入口](../src/routes/index.js)显式调用注册函数。先确认依赖是否可用，再决定注册位置。检查失败分支没有越权写入、敏感日志或多余响应字段。
5. 按[测试分层](testing.md)补例。局部运行 `npm run test:http` 和相应单测，涉及 SQL 时跑 `npm run test:integration`。同步错误码、已授权的契约资料与[实现记录](templates/implementation.md)。契约变更另跑 `npm run test:contract`。
6. 跑 `npm run verify`，检查 `git diff --check` 和新增文件，排除秘密和无关格式改动。按[记录模板](templates/devlog.md)留下依据、风险和下一步。停止自己启动的服务，独占的开发依赖可用 `npm run deps:down` 停止。

## 后端独立开发（origin）

独立业务默认由后端维护。初始化时在决策记录和 README 确认归属，运行 `npm run contract:init` 并填写来源。按 operationId 手写 OpenAPI、业务规则和验收例子，再开发路由、实现与测试。一次变更交付契约和接口文档，在实现记录引用对应版本。

## 前端已有契约（upstream）

先确认前端是唯一源，按[同步流程](contract-development.md)核实提交并接收。按差异补本地实现、测试与文档引用。规则有误时回源修订后重同步。项目码变化要运行 `npm run error-codes:generate`。两种流程合入前均运行 `npm run contract:check`、`npm run test:contract` 和 `npm run verify`。
