# 日志与请求生命周期

## 查看与清理

入口以 Pino 单流写 JSON Lines。按 README 启动后，在另一终端执行以下命令。美化仅使用开发依赖，不改变文件内容。

```sh
tail -F logs/development/worker-0/current.log | ./node_modules/.bin/pino-pretty -m message
```

先停服务，再执行 `NODE_ENV=development npm run clean:logs`。使用自定义根目录时也要注入相同的 `LOG__DIR`。脚本仅接受显式的 development 或 local，只删除该环境各 worker 下的 app.N.log 和 current.log 符号链接。

## 部署

挂载可写且支持符号链接的 `LOG__DIR`（默认 logs），每个副本使用独立根目录。实际目录为 `<根>/<NODE_ENV>/worker-<NODE_APP_INSTANCE>/`。PM2 自动分配数字实例号，独立进程默认为 0。**每个目录同时只能有一个写入进程**，包括滚动发布时的新旧实例。重启复用原目录。裸机或 PM2 若需区分进程，可在部署版本的 base 中显式加 pid、hostname，默认省略。

### 固定路径

日志根目录由 `LOG__DIR` 指定（默认 `logs`）。固定结构：

```text
$LOG__DIR / $NODE_ENV / worker-$NODE_APP_INSTANCE / current.log
```

- `current.log` 是稳定别名（符号链接），指向当前活动段 `app.N.log`；滚动后仍读这个路径
- Node 直接运行时 `NODE_APP_INSTANCE` 为 0（`worker-0`）；镜像内 PM2 cluster 时为 `worker-0..N-1`
- k8s：容器工作目录 `/app`，卷挂到 `/app/logs`，设 `LOG__DIR=/app/logs`、`NODE_ENV=production` → `/app/logs/production/worker-0/current.log`（多 worker 则 `worker-0..N-1`），每个 pod 一份卷，采集器读该目录

pino-roll 4 使用 app.N.log，current.log 链接到活动文件。仅按 1 GiB 滚动，单次写入可跨过阈值，不按天切分。保留最多五份历史，由 pino-roll 管理本次启动后的历史，启动时核对旧文件，每次打开新文件后按剩余名额淘汰旧历史，避免并发扫描将活动文件计入历史。SIGTERM、SIGINT 先停服，再结束流并等待 close。fatal 仅记录，退出由入口管理。

## 写入约定

- NODE_ENV 缺省 development。local、development 默认 debug，test 默认 warn，staging、production 默认 info。LOG__LEVEL 可选 trace、debug、info、warn、error、fatal。高于 info 会过滤访问日志。
- 每行含 UTC 毫秒时间 time、小写 level、service（APP__NAME 或包名）、env、version、category、message。分类为 access、application（默认）、business、system、database、cache、messaging、external、security、audit、job。业务事件必须有稳定的 event，使用小写点分名称。ID 采用字符串。结构由[测试契约](../test/schemas/log.schema.json)检查。
- controller 使用 request.log，向 service 显式传递包含 log 的 ctx。只使用固定消息和挑选过的 data 字段。例如 `request.log.info({ category: 'business', event: 'user.created', data: { user_id: String(id) } }, '创建用户')`。
- 禁止传入完整请求、响应、头、连接串或凭证。只允许安全的子日志绑定。根、data、headers、req.headers 下固定敏感键由 Pino 遮盖，普通调用另过滤未登记的顶层字段。自由文本匹配无法识别任意秘密。消息最多 2048 字符，data 序列化后超过 16384 字符整体替换。
- 未预期异常由统一处理器记录一条 error，应用码用 errcode。err 仅保留类型、固定安全消息、可选机器码、原因类型、retryable，只有 error 保留过滤后的栈帧。不要在调用链重复记录。
- 每次请求生成 UUID v4，忽略外部请求标识。成功和失败均返回 X-Request-Id，对应日志顶层 request_id。若启用跨域，需在 CORS 暴露该响应头。错误体仍只有 errcode、errmsg。
- 每请求一次 info 访问日志。http 包含 method、route 模板（未匹配为 [unmatched]）、status_code、duration_ms 和直连 client_ip，不信任代理转发头。连接超时和提前断开分别以 408、499 标记，仅用于日志统计。500 同样记 info，另有异常记录。

回归时按[测试指南](testing.md)核对请求标识、每请求条数和脱敏。文件测试使用独立临时目录。
