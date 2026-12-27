# 业务接口约定

本文只规定跨接口的通用约定。接入契约后，具体操作的字段、必填项、状态与响应结构以同版本 OpenAPI 为准，不在这里重复维护。

新资源使用单数名词，路径不带版本号，外部前缀只加一次。列表在资源根路径用 query 筛选，真实子资源才嵌套，状态变更用 PUT 动作子路径。保留[内置鉴权协议](authentication.md)的复数路径、会话 UUID 和令牌时间字段。

字段用 snake_case，普通对象用整数 id 和字符串 uuid，时间以 _time 结尾并输出 UTC ISO 8601。状态逐项说明 0、1 含义。按[校验规则](validation.md)显式声明未知字段策略。公开操作 scope 为 null，受保护操作声明具体角色并在 controller 首行执行同一权限检查。

## 成功

直接返回数据。详情 200 返回对象，新增 200 默认返回 `{id, uuid}`。更新和删除 204 空体，刷新令牌等需返回数据的 PUT 用 200。小列表 200 返回数组，空集为 `[]`。

持续增长的列表用正整数 page、per_page，默认 1 和 10，每页最多 100。service 处理缺省值。先限定可见范围，再筛选、计数、排序和分页。默认 id 降序，其他排序同值时追加 id。总页数向上取整，越界保留请求页码。把默认值写入模块规格，冻结后按原规格执行。空集第二页返回 200。

```json
{ "page": 2, "per_page": 10, "record_count": 0, "page_count": 0, "items": [] }
```

## 失败

只返回 errcode 和 errmsg，关联标识见 [X-Request-Id](logging.md)。例如登录失败为 HTTP 400，业务码 100400。框架未命中与业务对象不存在分开处理，先查[系统码](system-error-codes.json)和[项目码](error-codes.md)。

允许写入时在[登记表](../contracts/error-codes.yaml)登记唯一名称、号码、HTTP 状态和公开含义，运行 `npm run error-codes:generate` 和 `npm run error-codes:check`，核对[常量](../src/lib/error/project.js)和文档。upstream 有缺口时按[契约流程](contract-development.md)回源处理。
