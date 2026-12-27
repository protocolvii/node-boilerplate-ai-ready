# 可运行模块示例 · 当前用户

直接运行仓库中的 GET /user。这个只读操作以令牌身份为唯一查询条件，无需新增表或项目码。

| 模式     | /health/*、/hello 和普通业务路由 | authorizations 和 user |
| -------- | -------------------------------- | ---------------------- |
| disabled | 注册                             | 不注册                 |
| verify   | 注册                             | 不注册                 |
| full     | 注册                             | 注册                   |

普通业务路由必须在 full 分支之外注册。GET /hello 是后端自有示例，带 `contract: false`。只有它和两个 GET 探针可豁免，普通接口禁止照抄。

1. [路由](../../src/routes/user.js)注册 current、ROLE_MEMBER 和 schemas.current。[总入口](../../src/routes/index.js)仅在 full 模式调用 registerUserRoutes。
2. [schemas.js](../../src/api/user/schemas.js) 使用空 query 字段集，userResponse 独立供测试对照。
3. [controller.js](../../src/api/user/controller.js) 首行 await authenticate(request)，将 context(request) 和 id 传给 service.current。
4. [service.js](../../src/api/user/service.js) 调用 model.profile(db, id)，未查到有效员工时抛出 UNAUTHORIZED。
5. [model.js](../../src/api/user/model.js) 用 $1 绑定 id，排除软删、禁用行，只选公开列。

```sh
npm run contract:check
node --test test/http/auth.test.js
npm run test:integration
```

检查无凭证时 401、成功时 200 且不含 password_hash。扩展时按[命名表](../architecture.md)替换操作、身份来源和查询字段，按需求补数据归属、失败用例及独立 SQL 断言。写操作可沿同一组文件追踪 changePassword 的事务和 204 空体。
