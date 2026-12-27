# 镜像发布与回滚

## 构建和验收

在干净的 Git 提交上使用 Node 22.23.2、Docker Compose 和 [dbmate 2.39.0](database.md)。执行 `npm ci`、`npm run verify`、`npm run test:smoke`、`npm run test:smoke:image`，再执行 `npm run docker:build`。已接入契约时另按[契约指南](contract-development.md)验收。

[镜像](../build/Dockerfile)基于 Node 22.23.2 Alpine，构建阶段执行 `npm ci --omit=dev`，运行阶段以 node 用户在 /app 启动。发布标签为 `node-backend:$(git rev-parse HEAD)`，同一提交标签禁止覆盖。正式版给同一镜像增加语义版本标签，记录仓库摘要、提交和迁移版本。staging、latest 仅作别名。

## 先迁移，再发布

在同一提交的独立发布任务里，从仓库根目录执行以下命令。由编排分两步注入同一目标库的 DATABASE_URL，先用运行角色执行 `npm run check:db-deps`，通过后换迁移角色执行 `npm run db:release`。按目标数据库要求配置 TLS。关闭命令跟踪，禁用环境转储，将错误输出限制在受控环境。生产连接串不写进命令、镜像或文件仓库。

发布任务须独立注入 RELEASE_DB_MODE（standalone 或 shared）和 RELEASE_DB_SERVICE（预期服务名）。例如本仓默认值分别为 standalone 和 backend。预期值来自目标环境的部署配置，禁止从待发布文件动态推导。db:release 在连接前检查 db/ownership.js，文件缺失、非法、预期缺失或不一致均中止。开发和测试仍允许缺文件时回退独立模式。

[独立发布入口](../scripts/release-db.js)与开发和测试共用[参数封装](../scripts/dbmate.js)，按[归属](database.md)选择目录和版本表，使用 `--migration-lock`、`--no-dump-schema` 和 `migrate --strict`，以 `status --strict --exit-code` 放行。本地回退同样加锁并用 `rollback --strict`。共享库必须已有 app，生产禁止执行本地外部基线。各服务分配独立迁移角色，核对同名对象与未声明表。

先验证备份可恢复、迁移兼容旧副本。只执行一次，失败停止发布。应用镜像不带迁移工具，不传 DATABASE_URL。开发用的 npm 迁移脚本限定本机开发库。

## 注入配置与运行

部署在反向代理后时设置 `APP__TRUST_PROXY`（可信代理地址/CIDR 或跳数）：默认不信任代理头，`request.ip` 取连接对端地址，登录审计和 `last_login_ip` 会记成代理地址，以后加按来源限流也拿不到真实客户端 IP。只填可信代理，勿设 `true` 暴露给不可信来源，客户端可伪造 `X-Forwarded-For`。

按[清单](../.env.example)准备部署环境变量文件，由编排生成到仓库外。设置 APP__HOST=0.0.0.0、APP__PORT=3000、NODE_ENV=production（测试用 test）、LOG__DIR=/app/logs。填写 DB__HOST、DB__PORT、DB__NAME、DB__USER 和 DB__POOL_MAX。完整模板还要设置 REDIS__HOST 和 REDIS__PORT。将 DB__PASSWORD_FILE、REDIS__PASSWORD_FILE、AUTH__JWT_KEY_FILE、AUTH__SUB_KEY_FILE 分别指向 /run/secrets 下四个独立的只读文件，内容要求见[配置](configuration.md)。确保 UID 1000 可读。Redis 可使用独立或共享实例，遵循[撤销规则](authentication.md)。

接入现成 Redis 前逐项检查。

- 只支持具有单机语义的直连端点，不支持 Redis Cluster 或代理。客户端没有 Cluster 路由。确认目标库存在、时间同步，Redis 5 省略用户名，Redis 6+ 可配置 ACL。
- 运维侧确认 `maxmemory-policy` 必须为 `noeviction`，监控容量与写入失败。就绪标记仍在时，淘汰撤销键会放行旧令牌。禁止部分清键、回灌旧快照和公网暴露。
- 同一登录体系的 full 和 verify 必须使用相同地址、逻辑库、键前缀、JWT 和 SUB 密钥。确认认证及选库权限，verify 需要 GET、MGET，full 还需 EVAL、SET、PEXPIREAT、MULTI 和 EXEC。按[前缀切换步骤](authentication.md)协调变更。
- 主从切换可能丢失最近的撤销，即使就绪标记还在也有风险。暂停受保护流量，确认主节点稳定，重启 full 从数据库恢复并核对近期撤销后再放流。

外挂只校验令牌时显式注入 `AUTH__MODE=verify`，与 full 共享密钥和撤销缓存，先确认 full 已发布就绪标记。verify 无需黑名单表权限。禁用时设 disabled 并省略 Redis 和两把密钥。

以下命令假设 RUNTIME_ENV 和 SECRET_DIR 指向绝对路径，服务能从容器网络访问依赖。每副本使用独立日志卷。

```sh
docker run -d --name backend-1 --stop-timeout 30 --env-file "$RUNTIME_ENV" \
  -v "$SECRET_DIR:/run/secrets:ro" -v backend-1-logs:/app/logs \
  -p 127.0.0.1:3000:3000 "node-backend:$(git rev-parse HEAD)"
curl -fi http://127.0.0.1:3000/health/live
curl -fi http://127.0.0.1:3000/health/ready
```

本地开发仍用 Node watch。镜像[入口](../build/entrypoint.sh)预检配置，从[集群模板](../process.prod.json)生成仅调整实例数的副本，以 `exec` 启动 `pm2-runtime start /home/node/process.prod.json`。保留 /home/node 可写。默认使用 Node availableParallelism()，容器 CPU 配额与可见核心数可能不同，建议显式设置 WEB_CONCURRENCY（1–999）。NODE_APP_INSTANCE 由 PM2 注入。

峰值 PG 连接数按（副本数 + 滚动期间额外副本数）× 每副本 worker 数 × DB__POOL_MAX 估算。3 个副本加 1 个临时副本，每个 2 个 worker、池上限 10，共 80 条。另留迁移、运维和其他服务余量。启用鉴权时每 worker 还有一个 Redis 客户端。

## 探针、退出与日志

两个 GET 探针成功均返回 200 和 `{"status":"ok"}`，成功失败均带 X-Request-Id。live 仅检查 HTTP。ready 在 1 秒内检查已配置的 PostgreSQL。verify 可省略全部 DB__ 项，此时只检查 Redis 黑名单标记。full 启动必须配置 PostgreSQL。full 和 verify 均检查 Redis 黑名单标记，丢失时仅 full 触发恢复，verify 返回 503。disabled 缺少数据库、探测超时、依赖故障或正在退出时返回 503 和 `{"errcode":400013,"errmsg":"服务暂不可用"}`。监听关闭后新连接会失败。仅启动最小应用时只能通过 live。

用 `docker stop -t 30 backend-1` 停止。PM2 接收 SIGTERM 或 SIGINT，向 worker 发 SIGINT。worker 标记不可就绪，停止接收新请求，等待在途请求完成，由 Fastify 关闭钩子释放连接，刷新日志后退出。APP__SHUTDOWN_TIMEOUT 默认 10000 毫秒，镜像上限 12000，PM2 kill_timeout 为 15000，编排宽限期建议至少 30 秒，大集群按实测增加。正常 worker 和容器均返回 0。超时 worker 返回 1，PM2 7.1.4 在主动停止时仍可返回 0。告警需检查 stderr 中的关闭超时、worker 退出码和各 worker 的关闭日志。

stdout 输出受日志级别控制的集群启动 JSON，PM2 诊断走 stderr。采集 /app/logs/&lt;env&gt;/worker-&lt;n&gt;/current.log 指向的 JSON Lines，卷须允许创建、写入、重命名和删除。按[日志说明](logging.md)配置滚动采集。以下是 Kubernetes Pod spec 片段。ConfigMap 提供上述非秘密变量及文件路径，Secret 提供文件。emptyDir 随 Pod 销毁，须实时外送或使用每副本独立持久卷。

```yaml
terminationGracePeriodSeconds: 30
securityContext: { runAsUser: 1000, runAsNonRoot: true, fsGroup: 1000 }
containers:
  - name: backend
    image: node-backend:1.0.0
    envFrom: [{ configMapRef: { name: backend-env } }]
    volumeMounts:
      - { name: logs, mountPath: /app/logs }
      - { name: secrets, mountPath: /run/secrets, readOnly: true }
    startupProbe:
      httpGet: { path: /health/live, port: 3000 }
      periodSeconds: 2
      failureThreshold: 30
    livenessProbe:
      httpGet: { path: /health/live, port: 3000 }
    readinessProbe:
      httpGet: { path: /health/ready, port: 3000 }
      timeoutSeconds: 2
      periodSeconds: 5
volumes:
  - { name: logs, emptyDir: {} }
  - { name: secrets, secret: { secretName: backend-secrets } }
```

新副本就绪后逐批切流，检查失败率和日志。异常时暂停滚动，确认数据库仍兼容后切回上一摘要及对应配置，重新检查探针。结构不兼容时先按已演练的修复或恢复方案处理，禁止自动回退迁移。
