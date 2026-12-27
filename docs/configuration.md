# 本地配置

以[环境清单](../.env.example)和[解析入口](../src/config.js)为准。`npm run dev:setup` 补齐 .env.local 和缺失的开发秘密，保留非空配置。`npm run dev` 显式加载该文件，已有进程变量优先。`npm start` 使用注入的环境。不要提交本地文件、打印配置或把密码放在命令参数里。

| 配置                                                                                   | 要求与默认值                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APP__HOST、APP__PORT                                                                   | 必填主机名或 IP，端口 1–65535。仅 test 允许 0                                                                                                                                                            |
| APP__BODY_LIMIT、APP__SHUTDOWN_TIMEOUT                                                 | 正整数，默认 1048576 字节、10000 毫秒                                                                                                                                                                    |
| APP__TRUST_PROXY                                                                       | 默认 false 直接用连接对端地址；`true`、跳数（0–10）或逗号分隔的可信地址/CIDR/`loopback`/`linklocal`/`uniquelocal`。部署在反向代理后应配置，否则 `request.ip` 是代理地址，登录审计与 `last_login_ip` 记错 |
| NODE_ENV、APP__NAME                                                                    | 默认 development、包名，环境与级别见[日志](logging.md)                                                                                                                                                   |
| LOG__DIR、LOG__LEVEL、NODE_APP_INSTANCE                                                | 默认 logs、按环境、数字 0                                                                                                                                                                                |
| DB__HOST、DB__PORT、DB__NAME、DB__USER、DB__PASSWORD_FILE                              | 任一 DB__ 键启用整组，密码文件非空。DB__POOL_MAX 默认 10，范围 1–1000                                                                                                                                    |
| AUTH__MODE                                                                             | disabled、verify 或 full。省略时有任意 AUTH__ 或 REDIS__ 项即 full，否则 disabled。显式 disabled 忽略其余鉴权配置                                                                                        |
| REDIS__HOST、REDIS__PORT、REDIS__PASSWORD_FILE、AUTH__JWT_KEY_FILE、AUTH__SUB_KEY_FILE | verify 和 full 必填，full 还需数据库。三个文件各自独立，JWT 和 SUB 各为 64 位十六进制字符串。Redis 密码按 UTF-8 原文读取，仅去掉末尾一个 LF 或 CRLF，保留大小写和两端空格，拒绝空白文件                  |
| REDIS__USERNAME                                                                        | 可选，Redis 6+ ACL 用户名。省略时仅用密码认证，Redis 5 必须省略                                                                                                                                          |
| REDIS__DB                                                                              | 逻辑库号，整数 0–15，省略时为 0                                                                                                                                                                          |
| REDIS__KEY_PREFIX                                                                      | 省略或空串沿用原键。最长 128 字符，每段仅允许 ASCII 字母、数字、下划线和短横线，用单个冒号分段，禁止首尾冒号、空段和空白                                                                                 |
| AUTH__ACCESS_TTL、AUTH__REFRESH_TTL                                                    | 正整数秒，默认 7200、604800                                                                                                                                                                              |

连接池使用 PostgreSQL 会话参数，以下超时均为 1–2147483647 的整数毫秒。

- DB__STATEMENT_TIMEOUT_MS 默认 5000，限制单条语句执行时间。
- DB__LOCK_TIMEOUT_MS 默认 3000，限制每次等待数据库锁的时间。
- DB__IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS 默认 10000，事务内空闲超时后数据库断开连接。按最大黑名单恢复耗时评估此值。

新工作区 dev:setup 默认 full。先在 .env.local 指定模式，disabled 只生成数据库密码，verify 补齐两把密钥及 Redis 凭证。随机开发文件仅用于本地，接入已有服务需换用同环境的密钥和 Redis 配置。

只需存活接口时省略全部依赖组。完整开发用 `npm run deps:up` 启动[开发编排](../compose.yaml)的 PostgreSQL 和 auth profile Redis，端口绑定回环。冲突按[数据库说明](database.md)重选。测试用[独立编排](../compose.test.yaml)，无需复制开发秘密。

接入现成 Redis 时只启动需要的本地依赖，例如 `docker compose --env-file .env.local -f compose.yaml up -d postgres`。开发编排的 Redis 仍使用自动生成的 64 位小写十六进制密码。接入前核对[部署检查](deployment.md)。

新键同步清单、解析和[配置测试](../test/unit/config.test.js)，覆盖缺失、空白、非法范围、默认值和有效值。若需生成文件或映射端口，核对[初始化脚本](../scripts/dev-setup.js)与编排。

镜像入口额外读取 WEB_CONCURRENCY，默认按可用 CPU，显式值为 1–999 的十进制正整数，不带前导零。镜像限制 APP__SHUTDOWN_TIMEOUT 最大为 12000 毫秒。见[部署手册](deployment.md)。
