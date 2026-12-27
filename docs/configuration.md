# 本地配置

以[环境清单](../.env.example)和[解析入口](../src/config.js)为准。`npm run dev:setup` 补齐 .env.local 和缺失的开发秘密，保留非空配置。`npm run dev` 显式加载该文件，已有进程变量优先。`npm start` 使用注入的环境。不要提交本地文件、打印配置或把密码放在命令参数里。

| 配置                                                                                   | 要求与默认值                                                                                                      |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| APP__HOST、APP__PORT                                                                   | 必填主机名或 IP，端口 1–65535。仅 test 允许 0                                                                     |
| APP__BODY_LIMIT、APP__SHUTDOWN_TIMEOUT                                                 | 正整数，默认 1048576 字节、10000 毫秒                                                                             |
| NODE_ENV、APP__NAME                                                                    | 默认 development、包名，环境与级别见[日志](logging.md)                                                            |
| LOG__DIR、LOG__LEVEL、NODE_APP_INSTANCE                                                | 默认 logs、按环境、数字 0                                                                                         |
| DB__HOST、DB__PORT、DB__NAME、DB__USER、DB__PASSWORD_FILE                              | 任一 DB__ 键启用整组，密码文件非空。DB__POOL_MAX 默认 10，范围 1–1000                                             |
| AUTH__MODE                                                                             | disabled、verify 或 full。省略时有任意 AUTH__ 或 REDIS__ 项即 full，否则 disabled。显式 disabled 忽略其余鉴权配置 |
| REDIS__HOST、REDIS__PORT、REDIS__PASSWORD_FILE、AUTH__JWT_KEY_FILE、AUTH__SUB_KEY_FILE | verify 和 full 必填，full 还需数据库。三个文件各自独立，使用 64 位十六进制字符串                                  |
| AUTH__ACCESS_TTL、AUTH__REFRESH_TTL                                                    | 正整数秒，默认 7200、604800                                                                                       |

新工作区 dev:setup 默认 full。先在 .env.local 指定模式，disabled 只生成数据库密码，verify 补齐两把密钥及 Redis 凭证。随机开发文件仅用于本地，接入已有服务需换用同环境的密钥和 Redis 配置。

只需存活接口时省略全部依赖组。完整开发用 `npm run deps:up` 启动[开发编排](../compose.yaml)的 PostgreSQL 和 auth profile Redis，端口绑定回环。冲突按[数据库说明](database.md)重选。测试用[独立编排](../compose.test.yaml)，无需复制开发秘密。

新键同步清单、解析和[配置测试](../test/unit/config.test.js)，覆盖缺失、空白、非法范围、默认值和有效值。若需生成文件或映射端口，核对[初始化脚本](../scripts/dev-setup.js)与编排。

镜像入口额外读取 WEB_CONCURRENCY，默认按可用 CPU，显式值为 1–999 的十进制正整数，不带前导零。镜像限制 APP__SHUTDOWN_TIMEOUT 最大为 12000 毫秒。见[部署手册](deployment.md)。
