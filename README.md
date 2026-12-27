# Node.js 后端脚手架

用 Node.js 22、原生 JavaScript（ESM）和 Fastify 5 开发 HTTP API。数据存入 PostgreSQL，用手写 SQL 查询，用 dbmate 管理迁移。

仓库里有两个可以跟着读的例子。公开的 `GET /hello` 展示一个请求怎样经过各层并返回 JSON，无需数据库就能跑。受保护的 `GET /user` 展示怎样校验令牌、按当前身份查库，以及怎样处理用户失效。

新接口可以复用请求校验、错误响应和带请求标识的日志。应用构建与端口监听分开，写 HTTP 测试时可以直接注入请求，涉及事务和撤销状态的行为再用真实 PostgreSQL 和 Redis 验证。OpenAPI 契约可选，服务运行时不读取契约。

## 它适合什么，替你做了什么

适合从零起步的新服务或小项目；已有系统渐进改造、或者团队不用 Node 的，不适合。

- **结构和边界已经定好**：显式注册路由，`routes → controller → service → model` 各层职责清楚，新代码知道往哪放，见[架构](docs/architecture.md)。
- **鉴权可用可不用**：`AUTH__MODE` 三档。`full` 自带登录、刷新、退出、查当前用户、改密码和撤销黑名单；`disabled` 则完全不加载鉴权依赖。
- **契约可选**：不接契约也能开工；需要时选本仓维护（origin）或同步外部契约（upstream），不靠人肉同步文档。
- **真实数据库的约定**：手写 SQL 加迁移工具；测试跑真实 PostgreSQL 和 Redis，每例清表；共享库时表归属有明确约束。
- **工程底座齐全**：统一错误码、请求校验、带请求 ID 的结构化日志、健康探针、覆盖率与文档/迁移/契约静态检查、容器镜像和发布流程。
- **适合 AI 接手**：仓库带 `AGENTS.md`、按任务划分的项目 Skills、实现记录和开发记录，新来的 AI 有路可循。

## 先跑通一条请求

准备 Node.js 22.23.2 和 npm。在仓库根目录用 Bash 或 zsh 执行以下命令。选一个没有导出 `DB__*`、`REDIS__*` 或 `AUTH__*` 变量的终端，`npm start` 不会自动加载 `.env.local`。

```sh
npm ci
APP__HOST=127.0.0.1 APP__PORT=3000 npm start
```

另开终端发请求。

```sh
curl -i http://127.0.0.1:3000/hello
```

应看到 HTTP 200、响应头 `X-Request-Id` 和响应体 `{"msg":"hello world"}`。此时 `/health/live` 返回 200，说明进程能响应。这个例子没配数据库，也没启用鉴权，所以 `/health/ready` 返回 503，符合预期。

在启动服务的终端按 Ctrl+C 退出，释放 3000 端口。

## 配置本地开发环境

需要读写数据或调试登录时，再准备 Git、本机 Docker 和 Compose，以及[独立安装的 dbmate 2.39.0](docs/database.md#本地工具)。下文假设已运行 `npm ci`。如果复制模板时没有保留 Git 历史，先按[项目初始化](docs/development.md#项目初始化)建立可信的迁移基线。

### 先确认项目怎么用

新建或接手项目时，和负责人核对以下三项，把选择和理由记入 [DECISIONS.md](DECISIONS.md)。已有项目先核对现有配置，遇到冲突先确认，保留原值。

1. **哪些表由本服务维护？** [当前配置](db/ownership.js)是独立库模式。共用数据库时，迁移前先按[数据库约定](docs/database.md)声明自有表、外部依赖和基线，只迁移自有表。
2. **谁维护接口契约？** 运行 `npm run contract:inspect` 查看现状。本仓目前未接入契约。最迟在首个正式业务接口开发前确认归属，在项目 README 写明维护者和文档入口。
3. **谁负责登录？** 按下表选择 `AUTH__MODE`。鉴权模式与表归属、契约归属分别决定。

| 模式       | 适用场景             | 服务行为                                                               |
| ---------- | -------------------- | ---------------------------------------------------------------------- |
| `disabled` | 不需要登录           | 不加载鉴权密钥，不连接 Redis                                           |
| `verify`   | 由其他服务签发令牌   | 校验令牌及撤销状态，不注册会话和用户接口                               |
| `full`     | 本服务管理账号和会话 | 提供登录、刷新、退出、查询当前用户和修改密码，使用 PostgreSQL 和 Redis |

### 启动开发服务

以下流程适用于独立本地开发库。先在根目录新建或编辑 `.env.local`，写入已确认的模式，例如无需登录时写一行 `AUTH__MODE=disabled`。省略模式时 `dev:setup` 会默认写入 `full`。同名环境变量优先于文件，配置项见 [.env.example](.env.example) 和[配置说明](docs/configuration.md)。

```sh
npm run dev:setup
npm run deps:up
npm run db:migrate
npm run dev
```

- `dev:setup` 补齐本地配置，为缺失的数据库和 Redis 端口按需选取空闲端口，并在默认路径生成缺失的凭据。不要提交 `.env.local` 或 `.secrets/`。
- `deps:up` 启动 PostgreSQL 19，启用鉴权时还会启动 Redis。**若选择 `verify`**，需按[鉴权说明](docs/authentication.md)配置签发方的两把密钥并连接同一 Redis。单独生成的本地密钥和空 Redis 无法验证已有会话。
- `db:migrate` 应用迁移。`dev` 加载 `.env.local` 并监听源码变化。首次使用 `full` 时，另开终端按[管理员初始化步骤](docs/authentication.md#full-初始化)通过标准输入传入密码。没有默认密码。

使用默认地址时，执行 `curl -i http://127.0.0.1:3000/health/ready`。依赖就绪后应返回 HTTP 200 和 `{"status":"ok"}`。若仍是 503，先用 `npm run db:status` 核对迁移，启用鉴权时再检查 Redis 和撤销状态。

按 Ctrl+C 关闭服务。若开发依赖仅供自己使用，执行 `npm run deps:down` 停止容器并保留数据卷。

## 第一次使用要注意

- **`npm run dev` 与 `npm start` 不同**：前者会加载 `.env.local`，后者（以及容器镜像）只读环境变量；同名环境变量优先于文件。
- **三项决策先确认**：`AUTH__MODE`、[表归属](db/ownership.js)、契约归属。未确认前不要擅自选；选择和理由记入 [DECISIONS.md](DECISIONS.md)。
- **`verify` 模式不提供登录和账号接口**：需要签发方提供的两把密钥和同一个 Redis，本地生成的密钥、空 Redis 验证不了别人的令牌。
- **没有默认密码**：首次用 `full` 要按[管理员初始化步骤](docs/authentication.md#full-初始化)自己设。
- **不要提交 `.env.local` 和 `.secrets/`**，也不要把密钥打印到日志或终端历史里。
- **迁移只往前写**：不要手改已发布迁移和 [schema.sql](db/schema.sql)；复制模板没带 Git 历史时，先按[项目初始化](docs/development.md#项目初始化)建立首次提交。
- **改表前核对归属**：共享库只迁移自有表，外部表只声明依赖；别对开发库执行测试清表。
- **不要给业务接口加 `contract: false`**：目前只有 `/health/*` 和 `/hello` 在白名单里。
- **登录限流和并发保护没有内置**：上线前按部署环境选择网关限流或应用层方案；部署在反向代理后面时配置 `APP__TRUST_PROXY`，否则拿不到真实客户端 IP。

## 目录里有什么

```text
.
├── src/
│   ├── server.js           进程入口：连接依赖、监听端口、处理退出
│   ├── app.js              构建应用：装配校验、错误处理、日志和路由
│   ├── config.js           配置解析
│   ├── routes/             路由注册（index.js）和每个域一个路由文件
│   ├── api/<域>/           controller / service / model / schemas
│   └── lib/                通用能力：auth、db、error、logging、validation
├── db/
│   ├── ownership.js        表归属：独立库还是共享库，自有表与外部依赖
│   ├── dependencies.js     调用方依赖的外部表结构声明
│   ├── migrations/         独立模式的迁移
│   └── schema.sql          合并后的结构快照（不手改）
├── contracts/              接口契约：OpenAPI、错误码、角色与基线记录
├── scripts/                各类命令入口：初始化、迁移、检查、契约、发布
├── test/                   unit / http / contract / integration / image 与测试助手
├── docs/                   专题文档、模板、实现记录、决策和开发记录
├── build/                  Dockerfile 与镜像入口脚本
├── .agents/skills/         按任务划分的项目 Skills（新建、迁移、契约、初始化、记录）
├── compose.yaml            本地开发依赖（PostgreSQL、Redis）
├── compose.test.yaml       测试专用依赖
├── process.prod.json       镜像内的 PM2 配置
└── package.json            依赖与命令清单
```

新业务代码放 `src/api/<域>/` 和 `src/routes/<域>.js`；新表用迁移创建；专项文档在 `docs/`。

## 主要组件

| 组件                   | 作用                                        |
| ---------------------- | ------------------------------------------- |
| Node.js 22（原生 ESM） | 运行时，不引入 TypeScript 构建链            |
| Fastify 5              | HTTP 框架：路由、Schema、钩子与请求生命周期 |
| ajv / ajv-formats / qs | 请求参数校验与查询串解析                    |
| PostgreSQL 19 + pg     | 数据库与驱动，SQL 手写                      |
| dbmate 2.39.0          | 迁移工具，按归属区分迁移目录与记录表        |
| Redis 8 + redis 客户端 | 令牌撤销黑名单与会话状态                    |
| @node-rs/argon2        | 密码散列（Argon2id）                        |
| jose                   | 令牌签名（HS256）与内部加密（JWE）          |
| pino / pino-roll       | 结构化日志与按文件轮转                      |
| node:test（内置）      | 单元、HTTP、集成测试                        |
| ESLint + Prettier      | 代码规范与格式                              |
| Docker Compose / PM2   | 本地依赖与镜像内进程管理                    |

各层边界与实现细节见[架构](docs/architecture.md)和[鉴权](docs/authentication.md)。

## 从一个请求找到要改的代码

[进程入口](src/server.js)负责连接依赖、监听和退出。[应用构建](src/app.js)装配校验、错误处理和路由。[路由总入口](src/routes/index.js)逐个注册业务域，不扫描目录。

以 `full` 模式的 `GET /user` 为例，沿着下表可以从路径找到 SQL。

| 要改什么                 | 去哪里看                                    | 当前用户示例                                        |
| ------------------------ | ------------------------------------------- | --------------------------------------------------- |
| 方法、路径、操作名和权限 | [src/routes/user.js](src/routes/user.js)    | 将 `GET /user` 绑定到 `current`，声明 `ROLE_MEMBER` |
| 输入和响应字段           | [schemas.js](src/api/user/schemas.js)       | 请求用本地 Schema 校验，响应声明用于测试和契约对照  |
| 身份、参数和 HTTP 输出   | [controller.js](src/api/user/controller.js) | 首行鉴权，从身份中取得用户 ID                       |
| 业务规则和事务           | [service.js](src/api/user/service.js)       | 查询不到有效用户时返回未授权错误                    |
| SQL 和查询结果           | [model.js](src/api/user/model.js)           | `profile` 按 ID 查询用户资料                        |

新增接口时优先扩展已有域。新域按[模块示例](docs/templates/module.md)建立一个 `src/routes/<域>.js` 和对应的 `src/api/<域>/`，在总入口的 `full` 分支外注册普通业务路由。显式声明 `operationId` 和 `scope`。不要复制 [hello 路由](src/routes/hello.js)的 `contract: false` 示例豁免。

受保护的 controller 首行鉴权，只把所需上下文和参数交给 service。跨域调用公开 service。具体边界见[分层与注册](docs/architecture.md)和[接口规范](docs/api-conventions.md)。

## 改完怎样验证

| 命令                       | 检查范围                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `npm test`                 | 快速单元和 HTTP 测试，可从 [hello 测试](test/http/hello.test.js)看怎样注入请求            |
| `npm run check`            | 文档、模块结构、代码、格式、错误码、迁移和契约静态检查                                    |
| `npm run test:integration` | 在专用测试环境串行验证真实 PostgreSQL 和 Redis，无需开发环境文件                          |
| `npm run verify`           | 提交前依次运行静态检查、快速测试、覆盖率检查和集成测试，需要本机 Docker Compose 和 dbmate |

新增接口时覆盖成功、失败和数据副作用，参考[测试指南](docs/testing.md)。契约变更另跑 `npm run test:contract`。未接入时只检查内部规范，草稿仅做预检，两者均不能作为正式契约验收结果。

## 按任务继续读

- **接手已有工作**：先看[开发约定](AGENTS.md)和[开发指南](docs/development.md)，再查[未决事项](docs/decisions/OPEN.md)、[实现记录](docs/impl/)和[最近的开发记录](docs/devlog/)。[项目技能](docs/skills.md)列出了常用任务的操作步骤。
- **改字段或错误响应**：看[请求校验](docs/validation.md)和[项目错误码](docs/error-codes.md)。修改项目码后运行 `npm run error-codes:generate`。
- **改表**：先核对[迁移模板](docs/templates/migration.md)，用 `npm run db:new -- <小写名称>` 新建迁移。不要手改已发布迁移或 [schema.sql](db/schema.sql)。
- **接入 OpenAPI**：本仓维护时用 `npm run contract:init` 创建 `origin` 草稿。外部维护时按[契约开发流程](docs/contract-development.md)同步指定提交的 `upstream` 只读快照。角色和状态见[契约目录](contracts/README.md)。
- **排查请求或发布**：用响应头里的请求标识查[日志](docs/logging.md)。按[部署手册](docs/deployment.md)执行进程和镜像冒烟测试，先迁移再启动，用就绪探针决定何时切流。
