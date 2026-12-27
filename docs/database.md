# PostgreSQL 与迁移

现有 users、authorizations 等复数鉴权表为历史命名例外，保留原名。

## 本地工具

使用本机 Docker 引擎、Compose 和 Git。两个编排按摘要固定 PostgreSQL 19.0。下载 [dbmate 2.39.0 官方发布](https://github.com/amacneil/dbmate/releases/tag/v2.39.0)中与系统、架构匹配的预编译文件。在 macOS 或 Linux 上将下载文件安装为 PATH 中的独立命令，例如在下载目录运行以下命令（Apple Silicon）。

```sh
mkdir -p "$HOME/.local/bin"
install -m 755 dbmate-macos-arm64 "$HOME/.local/bin/dbmate"
export PATH="$HOME/.local/bin:$PATH"
dbmate --version
```

脚本检查版本为 2.39.0。无需全局 npm 包或宿主机 pg_dump。导出时仅给导出子进程设置专用 PATH，适配器核对回环端口和库名，调用对应容器内的 pg_dump 19.0，通过容器本地套接字访问。迁移和导出都使用本地 Docker，勿切换到远程上下文。

## 开发实例

`npm run dev:setup` 按 .env.example 补齐 .env.local，用回环 bind 探测并保留 PostgreSQL 和 Redis 的端口配置。已有非空项和凭证保留。首次生成的随机开发密码位于 .secrets/postgres，配置中只写路径。自定义路径需自行提供非空文件。已有数据卷不会因更换文件而自动修改密码。勿提交本地配置或凭证。

`npm run deps:up` 等待 PostgreSQL 健康检查。启用鉴权时同时启用 auth profile 并等待 Redis 健康检查。开发项目名取仓库目录名（compose 默认），同名目录即使路径不同也可能共用容器和卷，先核对项目名与端口。重命名目录后按新名字重新 `dev:setup`，旧卷需手动清理。端口冲突时先检查占用者，确认要换端口再依次执行 `npm run deps:down`、`npm run dev:setup -- --reselect`、`npm run deps:up`。同名环境变量优先于 .env.local，请避免残留的导出值。

一旦设置任一 DB__ 项，必须提供主机、端口、库名、用户名及密码文件。池上限默认 10，允许 1–1000。入口创建池并注册关闭钩子，注入 app.db。测试自行创建的池由创建者 end。连接按需建立。checkDatabase 执行 SELECT 1，配置数据库时 /health/ready 调用该检查。

## 表归属与共享库

仓库根目录的 `db/ownership.js` 决定归属，环境变量只决定连接。仅开发和测试缺少文件时回退独立模式，[发布](deployment.md)强制要求该文件，配置或模块加载出错直接停止。独立模式维护全库，使用 `db/migrations/`、`public.schema_migrations` 和 dbmate dump。切换到共享项目时保留独立迁移原件，改为以下形式。

```js
export const mode = 'shared';
export const service = 'device';
export const owned = ['device', 'device_cate'];
export const external = ['users', 'authorizations'];
export const externalBaseline = ['db/external/accounts.sql'];
```

服务和表名匹配 `^[a-z][a-z0-9_]*$`，表名不带 schema，禁止重复和交叉，管理表后缀保留。共享项目只在 `db/service-migrations/` 维护 owned 普通表和附属对象，统一位于 app。不要迁移外部表、改 schema 或引入视图、分区及自定义类型。发布前由库管理员准备 app。版本表为 `app.<service>_schema_migrations`，服务名需稳定且全库唯一。纯读服务可将 owned 设为 []，空目录无历史时迁移和状态检查直接成功，有历史则停止。

开发迁移与专用测试先核对容器端口、库名及角色，创建缺失的 app，再按列表执行 `db/external/*.sql`，最后迁移。仅放可信、可在事务内执行的外部表结构 SQL，不含事务控制或真实数据。路径、顺序与内容的 SHA-256 记录在本地 `app.<service>_external_baseline`。摘要改变时先备份，人工核对升级或换新卷，脚本不自动重建。无基线时自行准备依赖。发布入口从不加载基线。

共享导出用容器 pg_dump，逐项传 `-t app.<表名>` 和 `--schema-only --no-owner --no-privileges --strict-names`，排除外部表和迁移记录。空白名单生成一行 `-- No owned tables.`。开发和测试均忽略随机限制键。回退删除已声明表后导出会失败，先核对实际版本，再对齐对应版本的归属清单并重导。

### 依赖与权限

逐表核对 [依赖清单](../db/dependencies.js)，按实际 SQL 裁剪。columns 值为 PostgreSQL format_type 输出和是否可空，unique 每项为键列数组及可选的 pg_get_expr 谓词原文，privileges 为逐项必需的表级 DML。用运行角色注入 DATABASE_URL 后执行 `npm run check:db-deps`。只读事务检查 app USAGE、external 普通表、列、有效唯一索引和权限，允许无关列和索引。未声明 external 时明确跳过，无基线也会提示。

每个服务用独立非超级用户迁移角色，仅给 app USAGE、CREATE 和自有对象所有权，禁止继承外部所有者权限。运行角色只给 USAGE 及必要 DML。发布前检查同名对象，迁移后检查本服务迁移角色在 app 下拥有但未声明的表，本地共用角色只检查新增项。检查失败可能已有迁移提交，须停发并核对版本和实际对象。白名单不限制手写 SQL，权限和迁移审查共同保护外部表。

## SQL 与迁移

服务层用 `transaction(pool, async client => …)` 划定事务，所有参与的 model 共用该 client。普通查询用 pool.query，值用 $1 等参数绑定。不得隐式嵌套事务。失败回滚并释放连接，回滚失败时丢弃连接。唯一冲突可用 isUniqueViolation 识别。

独立项目初始迁移仅创建 app schema。表名显式限定为 app 下的 snake_case 名称，新表统一用单数。内置鉴权表 users、authorizations、authorizations_blacklist、authorizations_logs 沿用历史复数命名，作为例外保留原名。同一领域的表以领域名开头、下划线连接：主表就叫领域名（device），从表 device_ 前缀（device_cate、device_log），不要混用复数。外键列名与表名对齐，取 <表名>_id（device_id、device_cate_id）。普通对象使用 identity 整数 id、原生 uuid、UTC 时间语义的 timestamptz 和 is_del。bigint 转换前检查安全范围。使用 pk_、uk_、idx_、ck_ 前缀，软删唯一约束用部分唯一索引 WHERE is_del = 0。注释表、关键字段和状态，不建物理外键。

1. 用 `npm run db:new -- create_example` 创建 UTC 时间戳迁移。一次只处理一组变化。不可逆操作写清数据影响与恢复方案。
2. 用 `npm run db:migrate` 应用到已启动的开发容器，`npm run db:status` 确认 Pending 为 0。仅对确认可逆且数据可恢复的最后一条迁移执行 `npm run db:rollback`。
3. 迁移和回退成功后按归属显式导出。可用 `npm run db:dump` 重试导出。忽略随机限制键后有差异才替换 db/schema.sql，提交工具原始输出，严禁手改。导出失败时先查迁移状态。
4. `npm run check:migrations` 同时检查 db/migrations 和 db/service-migrations 的日期、命名、目录内重复版本和已发布文件 SHA-256。执行迁移仍只使用当前模式目录。默认对比 HEAD，CI 用 MIGRATIONS_BASE 指定可信的上次发布提交并获取其 Git 对象。禁止改名、删除或改写已发布文件。修正用新迁移。后续发布需补上版数据升级和约束兼容用例。

## 测试实例

只通过 `npm run test:integration` 或 `npm run test:db:reset` 进入。独立测试项目名为 node-ai-backend-test-<仓库目录名>-<路径摘要>，路径摘要取规范化绝对路径 SHA-256 的前 8 位十六进制。开发 Compose 仍沿用目录名。测试只加载 compose.test.yaml；测试容器、卷和锁按项目名隔离。固定公开测试凭证仅限此容器。脚本移除外部 DATABASE_URL、PG 和开发 DB__ 变量，按实际回环映射组装连接。禁止外部指定测试端口或 URL。迁移前核验实际数据库、登录用户和当前角色。测试迁移强制 --no-dump-schema，结构对照使用临时目录。独立空库验证初始迁移的应用、回退、重新应用，再重复迁移并核对状态。

文件按 --test-concurrency=1 运行，文件内也保持串行。每例 beforeEach 调用 resetDatabase，同一事务内重新验明身份并用一条 `TRUNCATE ONLY …, ONLY … RESTART IDENTITY` 清表。共享模式只清 owned 和 external 指定的测试副本，引用方在前。逐表 ONLY 排除未声明的继承子表，分区不受支持。禁止 CASCADE，未列入的表引用目标时整笔失败。保留各服务迁移记录、基线标记和未声明表。独立模式固定清单含 users、authorizations、authorizations_blacklist 和 authorizations_logs。后两张为只追加审计表，使用 bigint 主键与创建时间。测试 Redis 使用独立容器和动态回环端口，关闭持久化。动态端口在容器重启后会变，测试连 Redis 一律用 test/helpers/database.js 的 testRedisPort() 现查，不读缓存的环境变量。独立模式新增业务表必须同步更新固定清单。

共享测试使用 node-ai-backend-shared-test-<仓库目录名>-<路径摘要>，每次重建并销毁专用测试卷，包括重置命令。必须能从空库准备全部外部依赖。预检后用容器 pg_dump 比对迁移前后外部结构与数据，再校验自有表名单和已提交快照。清表发生在比对之后。

本地退出删除容器和网络，保留独立测试卷。设置 CI=1 会在前后销毁测试卷。每个用户按项目名建 ~/.node-ai-backend-test-<仓库目录名>-<路径摘要>.lock 目录跨工作树互斥，不同仓库副本可并行。同一 Docker 引擎不要跨用户并行运行。强制终止后，确认无在途任务才可用 rmdir 移除遗留空锁目录。

并行工作树应分别核对开发项目名、测试项目名、端口和挂载。达到约 20–30 个文件、200–300 个用例或热启动超过 30–60 秒时先评估分组库。迁移耗时超过总时长的 20–30% 时再评估模板克隆。

建表和上版升级验证见[迁移工作单](templates/migration.md)。service 负责关联完整性，删除后仍占用编号的例外写入[实现记录](impl/)。
