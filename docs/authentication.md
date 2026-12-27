# 鉴权与当前用户

## 模式与职责

`AUTH__MODE=full` 注册下述五个接口，负责管理员初始化、签发、撤销和恢复。verify 只向业务 controller 提供 authenticate，沿用签名、sub、有效期、身份、scope 和撤销检查。两种模式共用签发方的两把密钥与同一 Redis。HS256 验签密钥也能签名，仅分发给可信服务。

verify 不注册会话和用户路由，不读写黑名单表。启动、请求和就绪探测都不恢复缓存。Redis 断线或 auth:ready 缺失时拒绝认证并返回 503，由 full 服务恢复。disabled 不加载密钥或连接 Redis。只有 full 允许 admin:init。业务路由在模式分支外独立注册，受保护操作仍须先鉴权。

## full 初始化

按 README 初始化开发依赖并执行迁移。已有 M4 工作区也需再运行一次 `npm run dev:setup`。它会保留已有配置和密钥，并在缺失时生成两个独立的 32 字节随机密钥文件。`AUTH__JWT_KEY_FILE` 用于 HS256 签名，`AUTH__SUB_KEY_FILE` 用于 JWE dir / A256GCM。文件内容为 64 位十六进制。所有实例使用同一组密钥，环境之间隔离。更换任意一个密钥都会使原令牌失效。禁止打印整个配置。

首次创建管理员时，在 Bash 或 zsh 执行以下命令。将 admin 替换为所需用户名。

```sh
( stty -echo; trap 'stty echo' EXIT; IFS= read -r pw && printf '%s' "$pw" | npm run admin:init -- admin )
```

输入密码后回车，终端不显示输入。也可以从秘密管理工具直接管道传入密码。命令使用环境变量或本地 .env.local 的数据库配置，从非交互标准输入读取 UTF-8，移除一个末尾换行。首次初始化在事务中锁表检查，已有未软删管理员时拒绝重复初始化。没有默认密码或应急主密码。该命令不用于重置密码。

本地回环之外须使用受保护的链路。账号名为 1–100 个字符，密码为 1–1024 个字符，保留空白和大小写。客户端传原文。旧 MD5 + SHA-256 凭据不兼容，迁移需另行制定方案。

## HTTP

登录以 Fastify 的 request.ip 和原始用户名为键，首次尝试开启固定窗口，默认 60 秒内允许 5 次，登录事务成功提交后清零。窗口内超额直接返回 HTTP 503 和系统码 400013。每个进程最多保留 10000 组，满时拒绝新组合，后续请求清理到期项。各 worker 独立计数，重启清零。反向代理下应用可能只看到代理地址，网关需按真实来源及全局流量限流。

不存在的账号仍执行等成本散列。登录与改密共享进程内 Argon2id 并发额度，默认 2，满时直接返回 503 和 400013，不排队。配置见[本地配置](configuration.md)。

除登录外使用单个 `Authorization: Bearer <token>` 请求头。输入对象用 JSON。表中 id 为令牌响应里的会话 UUID。

| 方法与路径                         | 凭证及输入                                             | 成功         |
| ---------------------------------- | ------------------------------------------------------ | ------------ |
| POST /authorizations               | username、password                                     | 200 令牌对象 |
| PUT /authorizations/{auth_uuid}    | 该 id 的 refresh                                       | 200 令牌对象 |
| DELETE /authorizations/{auth_uuid} | 该 id 的 access                                        | 204 空体     |
| GET /user                          | access                                                 | 200 当前员工 |
| PUT /user/password                 | access 和 old_password、new_password、confirm_password | 204 空体     |

令牌对象包含 id、access_token、expires_in、refresh_token、created_at、updated_at。登录时两个时间一致，刷新保留创建时间，均为 UTC ISO 8601。当前员工仅返回 id、username、uuid、mobile、last_login_time、last_login_ip、user_type。此处 id 是员工整数主键。

请求格式错误沿用[校验约定](validation.md)。凭证缺失、过期、类型或主体不匹配、已撤销及刷新重放返回 401 / 100403。身份有效但缺少权限返回 403 / 100404。Redis 无法确认撤销状态返回 503 / 400013。账号密码错误、禁用和改密规则见[项目错误码](error-codes.md)。以 contracts/error-codes.yaml 为唯一登记表，解析规则见[契约开发](contract-development.md)。修改后运行 `npm run error-codes:generate` 并提交本地常量和文档，`npm run error-codes:check` 检查同步。运行时不读登记表。

## 权限和会话

受保护的 controller 第一行调用 authenticate，返回 id、scopes。操作会话时用 authenticateSession 额外取得 sid、jti 和 exp。先验签和检查有效期，再解密 user 命名空间下的主体，检查令牌类型、scope、会话绑定及 Redis 撤销状态。普通员工签发 ROLE_MEMBER，管理员 10 显式签发 ROLE_MEMBER 和 ROLE_ADMIN。ROLE_STUDENT 留给独立主体，员工表不签发。refresh 只有 ROLE_REFRESH_TOKEN。

数据权限由 service 使用 src/lib/auth/ownership.js。canRead 要求可见范围与归属有交集，canWrite 要求管理范围覆盖全部归属，空归属拒绝。批量操作先检查每个目标，再执行写入。没有隐含管理员豁免。

- AUTH__ACCESS_TTL 默认 7200 秒，AUTH__REFRESH_TTL 默认 604800 秒。每次登录建立独立会话，库中只存令牌标识和到期时间。登录验密后锁定用户行并复核 PHC，刷新、注销、改密使用相同锁顺序。
- 刷新会同时替换两枚令牌。条件更新校验员工、会话、旧 refresh jti、状态和有效期。仅更新成功者撤销旧 access。客户端应一次保存两枚新令牌。
- 注销只撤销当前会话。改密在同一事务内更新 PHC 并撤销该员工全部会话。撤销记录只追加，Redis 使用原 exp 作为绝对过期时间。各主机需要时钟同步。
- Redis 使用 REDIS__HOST 和 REDIS__PORT。开发 auth profile 只映射回环端口。dev:setup 生成独立的 REDIS__PASSWORD_FILE，内容为 64 位小写十六进制。开发编排使用 noeviction，禁用 RDB 与 AOF，禁止部分清键、恢复旧快照或开放公网访问。普通检查一次 MGET 读取就绪标记和撤销键。full 启动强制恢复。请求和探针发现标记无效时共用同一次恢复，拿锁后再次检查，其他进程已完成时跳过。恢复从 PostgreSQL 读取有效记录，每批最多写入 500 条。恢复期间 ready 键暂存本次随机标识，仅值为 1 表示就绪。每批及最后发布前均核对标识，避免 Redis 中途重启后发布残缺结果。失败后由后续请求重试。恢复持有事务级独占咨询锁，撤销写入持有同编号共享锁。
- 改密关闭访问或刷新令牌仍有效的会话，跳过两者均已过期的历史记录。仅对未过期访问令牌批量追加撤销审计并写缓存。
- 先写入数据库事务内的审计，再写 Redis，最后提交。审计失败不更新缓存，Redis 失败回滚数据库。若缓存已写入而提交结果未知，保留拒绝直到到期，避免误放行。此时可能需要重新登录。恢复依据已提交的审计记录。审计表按事件追加，容量规划需考虑历史增长与启动时有效记录数。

## 密码互验

选用 @node-rs/argon2 2.2.2。M0 在 Darwin arm64 实测 argon2 0.45.3 在 Node 22.13.0 导入时崩溃，所选库在 22.13.0 与 22.23.2 均可加载并完成验证。新写入使用 Argon2id v19，m=65536 KiB、t=3、p=1，随机盐和 32 字节摘要。单列 password_hash 保存完整 PHC，验证参数从该串读取。每个并行散列约需 64 MiB 工作内存，部署时按进程和并发量预留。

test/fixtures/password.json 含共享固定向量及 Python argon2-cffi 随机盐 t=4 样本。用 `node --test test/unit/auth.test.js` 验证原文、修改一个字符和随机盐。反向互验可将 hashPassword 输出和同一原文交给 Python PasswordHasher.verify。真实依赖测试用 `CI=1 npm run test:integration`，会清除专用测试卷。

## 共享 Redis 与版本验证

使用 RESP2，支持 Redis 5.x、6.x、7.x 和默认测试版本 8.12.2 的单机语义端点。撤销在 MULTI/EXEC 内依次执行 SET 和 PEXPIREAT，恢复在同一个 Lua 脚本内执行这两条命令。已到期的撤销仍写审计，跳过缓存写入。

前缀按登录体系分配。同一签发方的 full 和 verify 共用地址、逻辑库、前缀和两把密钥，不同登录体系分配不同前缀并隔离密钥与审计数据。默认键为 `auth:ready` 和 `auth:revoked:<jti>`。设 `REDIS__KEY_PREFIX=org:prod` 后使用 `org:prod:auth:ready` 和 `org:prod:auth:revoked:<jti>`。前缀只隔离键名，不能代替访问控制。

切换无需迁移数据库或重签令牌。旧标记和撤销键对新配置失效，旧键不会自动清除。协调所有实例暂停流量，等待在途撤销提交，用新前缀启动 full 从审计表恢复，确认就绪后再切换 verify 并恢复流量。混用新旧前缀可能漏掉撤销。

准备好 Docker 和 dbmate 后，在仓库根目录串行执行以下命令。测试使用专用编排，省略 TEST_REDIS_IMAGE 时默认使用 redis:8.12.2。

```sh
for tag in 5.0.14 6.0.20 6.2.16 7.2.5; do
  TEST_REDIS_IMAGE=mirror.gcr.io/library/redis:$tag node scripts/test-db.js auth || exit 1
done
```
