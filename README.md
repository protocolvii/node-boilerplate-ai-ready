# node-boilerplate-ai-ready

一个面向 AI 编程的 Node.js 后端脚手架。团队选定一次技术架构，不同的 AI Agent 就可以沿用同一套模块结构、接口规范和测试流程，从新建项目一直用到后续迭代。

推荐**按契约开发**。你可以和 [react-boilerplate-ai-ready](https://github.com/protocolvii/react-boilerplate-ai-ready) 一起用，让前端 AI 在做页面时起草接口，后端 AI 根据双方确认的契约实现和验证。也可以独立开发后端，自己定义 API 或接入已有契约。

**把仓库交给 AI** 时，在项目根目录打开编程工具，直接发送下面这句话。

> 请先读 AGENTS.md，按 .agents/skills/project-init/SKILL.md 初始化本地开发环境。先核对现有配置和决策，集中向我确认登录方式、契约维护方和数据库表归属，说明各选项的影响。确认后继续配置、迁移、启动并验证。保留已有配置，不要输出凭据。最后报告访问地址、检查结果和未完成事项。

[和 React 前端一起开始](#配合-react-前端使用) · [独立开发后端](#独立使用后端) · [查看初始化步骤](#初始化本地开发环境) · [只试跑一个请求](#只试跑一个请求)

快速查阅 [目录](#目录结构) · [日志](#日志与请求追踪) · [参数校验](#请求参数校验) · [错误码](#错误处理与错误码) · [环境配置](#环境配置与-envlocal) · [数据库迁移](#数据库迁移)

## 为什么为 AI 准备脚手架

AI 可以从零设计一个后端。做第二个项目、换一个 Agent，甚至重新开始一段对话时，它也可能重新选择框架、数据库访问方式和代码组织方式。团队随后要维护多套解决相同问题的代码。

这个仓库把反复用到的决定写进代码、操作指南和自动化检查。比如新增一个接口，AI 可以从现有模块找到写法，按项目约定注册路由，再运行测试核对权限、返回值和数据变化。换人或换 Agent 时，还能查到哪些决定已经确认、哪些问题仍待解决。

## 核心特性

| 团队希望统一的事情    | 仓库提供的支持                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI 如何开始和接手工作 | [AGENTS.md](AGENTS.md) 按任务指向源码和测试，[项目 Skills](docs/skills.md) 描述操作步骤，[决策](DECISIONS.md)和[开发记录](docs/devlog/)保留上下文 |
| 代码如何组织          | 固定技术栈和模块分层，统一请求校验、错误码、日志和数据库迁移方式                                                                                  |
| 前后端如何协作        | 通过 OpenAPI、业务规则和验收用例约定接口，支持版本同步、差异检查和契约测试                                                                        |
| 哪些后端能力可以复用  | 可选的登录、令牌刷新与撤销、当前用户和改密接口，以及数据库连接、事务、请求追踪和健康检查                                                          |
| 如何验证和交付        | 单元测试、HTTP 测试、真实数据库集成测试、覆盖率检查、Docker 镜像和部署冒烟测试                                                                    |

## 契约驱动开发

契约是前后端共同认可的接口说明。两个 Agent 分别写页面和服务时，都能从同一份定义回答三个问题。

- **怎么调用？** OpenAPI 写清请求方法、路径、身份要求、参数、响应结构和错误码。
- **业务上允许什么？** 业务规则补充数据归属、状态变化和操作限制。
- **怎么算做对了？** 验收用例说明成功和失败时返回什么、哪些数据应该改变或保持不变。

新接口先约定这些内容，再写实现和测试。需求变化时，先在维护契约的仓库更新定义，另一端同步对应版本。这样可以追溯一次联调使用的是哪份约定。

### 前后端如何协作

以配套 React 项目维护契约为例，前端可以先用 Mock（本地模拟接口）验证交互，后端同时实现真实接口。

```mermaid
flowchart TD
    A[前端 AI 根据需求开发 UI] --> B[起草 OpenAPI、业务规则和验收用例]
    B --> C[双方审查并确认契约版本]
    C --> D[前端用 Mock 验证页面和请求]
    C --> E[后端同步契约并实现接口]
    E --> F[验证权限、响应和数据变化]
    D --> G[连接真实服务联调]
    F --> G
```

两个项目可以分别运行。后端只在开发和验收时使用契约，服务运行时使用本地代码和校验规则。草稿可以提前检查，正式验收需要确认冻结范围并运行对应测试。

## 开始使用

### 配合 React 前端使用

1. 分别准备前端和后端仓库。在 [React 项目](https://github.com/protocolvii/react-boilerplate-ai-ready#项目-skills) 中使用默认的 `managed` 模式，让前端 AI 随页面起草契约、编写 Mock 和测试。交接前用 `refine-contract` 审查遗漏，确认后再授权冻结。
2. 如果由前端持续维护契约，向后端 AI 提供前端仓库的本地路径和完整的 40 位 Git 提交号。后端按 `upstream` 接收只读快照，后续修改回到前端仓库进行。若要移交给后端维护，按[契约移交流程](docs/contract-development.md#归属起草与移交)确认交接版本。
3. 按下方流程[初始化后端](#初始化本地开发环境)。后端 AI 核对操作清单和已有实现，补齐接口与测试。首次联调可从登录、刷新、退出、当前用户和改密五个内置接口开始，逐项核对差异。
4. 前端从 Mock 切到真实服务时，按[前端启动说明](https://github.com/protocolvii/react-boilerplate-ai-ready#开始开发)设置 `dev.proxyTarget`。两端默认开发端口都是 3000，同机运行可先把后端 `APP__PORT` 设为 3002，代理目标相应改为 `http://127.0.0.1:3002`。

给前端 AI 的任务可以这样写。

> 根据已确认的需求开发页面，同时起草 OpenAPI、业务规则和验收用例，编写 Mock 和测试。列出待确认的规则。交接时告诉我契约来源、提交号、变更接口和冻结范围。

给后端 AI 发送开头的初始化指令时，可以补充下面这段。

> 前端负责维护契约，本地仓库是 <路径>，版本是 <完整提交号>。请先核对来源和状态，按 contract-sync 流程同步。对照现有接口列出差异，涉及权限或表结构的新决定先和我确认。

### 独立使用后端

不需要安装 React 项目。发送开头的初始化指令，并根据情况补充一句。

| 项目情况                 | 可以告诉 AI                                                              |
| ------------------------ | ------------------------------------------------------------------------ |
| 新建 API，由后端设计接口 | 由本仓维护契约（`origin`），先起草 OpenAPI、业务规则和验收用例供我审查。 |
| 已有独立的契约仓库       | 由外部仓库维护（`upstream`），先核对来源和格式，确认兼容后同步指定提交。 |
| 暂时没有契约             | 保持未接入，按已确认需求和内部接口规范开发，用测试和实现记录说明行为。   |

后端整仓使用一个契约角色。**当前模板未接入契约**，可在[契约目录](contracts/README.md)查看接入要求。初始化时在这里更新实际维护者、归属和文档入口。

### 初始化本地开发环境

AI 和手动操作使用同一套[初始化流程](docs/development.md#项目初始化)。先检查 Git 工作区、已有配置、[决策记录](DECISIONS.md)和[表归属](db/ownership.js)。准备 Node.js 22.23.2、npm、Git、本机 Docker Compose 和[独立安装的 dbmate 2.39.0](docs/database.md#本地工具)。复制模板时若丢失 Git 历史，先由负责人核对并手动建立迁移基线。

```sh
npm ci
npm run contract:inspect
```

**初始化前需要你确认三件事。** 已有明确记录时沿用，缺失或冲突时先核实。

| 问题                 | 选项与影响                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 谁负责登录？         | `disabled` 无需登录。`verify` 只验证已有令牌，需要签发方的两把密钥和同一 Redis。`full` 由本服务管理账号和会话，需要 PostgreSQL 和 Redis。 |
| 谁维护接口契约？     | 本仓维护、外部仓库维护或暂不接入。归属未定时保持未接入，先不创建或覆盖契约。                                                              |
| 哪些表归本服务管理？ | 模板默认独立库。共用数据库时先声明自有表和外部依赖，按[数据库指南](docs/database.md)预检，只迁移自有表。                                  |

将选择和理由记入 [DECISIONS.md](DECISIONS.md)。确认由本仓维护时，用 `npm run contract:init` 创建草稿并填写真实来源。确认由外部维护时，按[同步流程](docs/contract-development.md)核实源提交声明为 `origin`，再运行 `npm run contract:sync -- <本地源仓库> <完整提交号>`。

在根目录新建或补充 `.env.local`，先写入确认的 `AUTH__MODE`。保留已有配置，核对同名环境变量是否覆盖文件。`dev:setup` 省略模式会写入 `full`，不能据此推断项目需要登录。不要提交本地配置和凭据。

独立本地开发库按以下顺序启动。运行迁移前核对目标确实是开发实例。

```sh
npm run dev:setup
npm run deps:up
npm run db:migrate
npm run dev
```

`dev:setup` 补齐本地配置，`deps:up` 启动开发依赖。`verify` 还需核对签发方配置，本地生成的密钥和空 Redis 无法验证已有会话。`full` 首次使用按[管理员初始化步骤](docs/authentication.md#full-初始化)通过标准输入设置密码，没有默认密码。

**如何确认初始化完成？** 保持服务运行，在另一个终端执行以下命令。示例使用后端默认端口。

```sh
npm run check
npm run db:status
curl -i http://127.0.0.1:3000/health/live
curl -i http://127.0.0.1:3000/health/ready
```

静态检查通过、迁移已应用、两个探针都返回 HTTP 200，响应头包含 `X-Request-Id`。让 AI 汇报实际地址、配置选择、迁移和检查结果，以及仍需处理的事项。若就绪探针返回 503，检查数据库连接、迁移状态和启用鉴权时的 Redis。

按 Ctrl+C 停止服务。开发依赖仅供自己使用时，可用 `npm run deps:down` 停止容器并保留数据卷。

### 只试跑一个请求

只需要 Node.js 和 npm。在没有导出 `DB__*`、`REDIS__*` 或 `AUTH__*` 变量的 Bash 或 zsh 终端运行以下命令。`npm start` 不加载 `.env.local`。

```sh
npm ci
APP__HOST=127.0.0.1 APP__PORT=3000 npm start
```

另开终端执行 `curl -i http://127.0.0.1:3000/hello`。预期返回 HTTP 200、`X-Request-Id` 和 `{"msg":"hello world"}`。未配置数据库时 `/health/ready` 返回 503，这次试跑只验证 HTTP 服务。

## 如何让 AI 继续开发

[项目 Skills](docs/skills.md) 是仓库内的任务指南。工具未自动发现时，直接让 AI 读取对应文件。

| 任务       | 入口                                                   | 可以直接交给 AI 的指令                                                         |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| 首次启动   | [project-init](.agents/skills/project-init/SKILL.md)   | 按本页开头的指令初始化并验证服务。                                             |
| 新增接口   | [create-module](.agents/skills/create-module/SKILL.md) | 按已确认的契约实现接口，优先复用已有模块，补齐权限、失败路径和数据变化的测试。 |
| 调整表结构 | [add-migration](.agents/skills/add-migration/SKILL.md) | 核对表归属，按已批准的设计新增迁移，验证空库建表和已有库升级。                 |
| 核对契约   | [contract-sync](.agents/skills/contract-sync/SKILL.md) | 只读对比新版本，列出受影响的接口和不兼容变更，暂不同步。                       |
| 交接工作   | [devlog](.agents/skills/devlog/SKILL.md)               | 记录本次选择、验证结果、未解决问题和下一位接手者的第一步。                     |

换 Agent 时，可以让它先读 [AGENTS.md](AGENTS.md)、[最近记录](docs/devlog/)、[实现记录](docs/impl/)和[未决事项](docs/decisions/OPEN.md)，对照工作区说明进度，再继续开发。

## 技术架构

Node.js 22 直接运行原生 JavaScript（ESM）。Fastify 5 处理 HTTP 请求，PostgreSQL 19 存储数据，使用手写 SQL 和 dbmate 迁移。启用鉴权时用 Redis 检查令牌撤销状态。

从 [GET /user](src/routes/user.js) 可以看到一个受保护请求的完整路径。

1. [路由](src/routes/index.js)显式注册模块，每个接口声明操作名和权限范围。
2. [Controller](src/api/user/controller.js) 调用鉴权函数，提取当前用户 ID。
3. [Service](src/api/user/service.js) 执行业务规则，处理用户已失效的情况。
4. [Model](src/api/user/model.js) 用 SQL 查询用户资料。

## 目录结构

```text
.
├── AGENTS.md             AI 开发约定与任务入口
├── .agents/skills/       初始化、模块开发、迁移、契约和交接流程
├── src/
│   ├── server.js         连接依赖、监听端口、处理退出
│   ├── app.js            构建应用，装配校验、错误处理和路由
│   ├── config.js         解析并校验环境变量
│   ├── routes/           每个业务域一个路由文件，在 index.js 注册
│   ├── api/<域>/         请求处理、业务规则、SQL 和 Schema
│   └── lib/              鉴权、数据库、校验、错误处理和日志
├── contracts/            接口契约与项目错误码
├── db/                   表归属、迁移和数据库结构快照
├── test/                 单元、HTTP、集成和契约等测试
├── scripts/              初始化、检查、迁移和发布脚本
├── build/                容器镜像与启动脚本
└── docs/                 专题指南、实现记录和开发记录
```

新增接口先找已有业务域。确需新建时，按[模块模板](docs/templates/module.md)建立路由和对应目录，在[路由入口](src/routes/index.js)显式注册。普通业务路由放在 `full` 分支外，受保护的接口在 Controller 首行鉴权。详见[分层与注册](docs/architecture.md)。

## 开发约定

让 AI 修改项目时，先读 [AGENTS.md](AGENTS.md)，再按任务查看下面的实现和测试。修改接口还要同步测试、文档和已接入的契约。

### 日志与请求追踪

每次请求都有独立的 `X-Request-Id`，成功和失败时都会返回。排查问题时，复制响应头里的值，在 JSON 日志中查找对应的 `request_id`，即可关联访问记录和异常。默认本地开发环境可在另一个终端查看实时日志。

```sh
tail -F logs/development/worker-0/current.log | ./node_modules/.bin/pino-pretty -m message
```

新增日志只写固定消息和选定字段，避免记录凭据、完整请求体和配置。未预期异常由统一处理器记录一次。修改日志字段时对照[日志结构](test/schemas/log.schema.json)和[脱敏测试](test/http/logging.test.js)。详见[日志级别、轮转与清理](docs/logging.md)。

### 请求参数校验

在业务域的 `schemas.js` 声明路径参数、查询参数、请求头和 JSON 请求体。路径、查询和请求头按声明转换类型，JSON 保留原始类型。例如布尔字段可以接收查询参数 `enabled=false`，JSON 中则要传 `false`，字符串 `"false"` 会被拒绝。

必填且非空的字符串要同时声明 `required` 和 `minLength: 1`。响应 Schema 仅供测试和契约对照，不注册到运行时路由。改字段时参考[用户接口 Schema](src/api/user/schemas.js)，按[校验规则](docs/validation.md)补充[成功和失败用例](test/http/validation.test.js)。

### 错误处理与错误码

[统一错误处理器](src/lib/error/handler.js)设置 HTTP 状态，响应体只包含 `errcode` 和 `errmsg`。例如账号或密码错误返回 HTTP 400，响应体为 `{"errcode":100400,"errmsg":"账号或密码不正确"}`。客户端可以根据错误码区分同一 HTTP 状态下的不同原因。

- 参数类型错误、未登录等通用问题先查[系统码](docs/system-error-codes.json)。业务规则未满足时查[项目码](docs/error-codes.md)，使用 [AppError](src/lib/error/index.js) 抛出预期错误。
- 新增业务码时，先确认契约维护方。本仓可写时修改[项目码清单](contracts/error-codes.yaml)，运行 `npm run error-codes:generate`。`upstream` 模式回源修改后同步，禁止手改快照或生成文件。

按[接口规范](docs/api-conventions.md)测试 HTTP 状态和错误体，运行 `npm run error-codes:check` 核对生成结果。

### 环境配置与 .env.local

[.env.example](.env.example) 列出可用变量。本地开发使用 `.env.local`，`npm run dev` 显式加载它。`npm start` 和容器使用注入的环境变量。修改文件后若配置没有生效，先检查进程中是否已有同名变量，它的优先级更高。

`APP__` 控制监听地址和端口，`LOG__` 控制日志，`DB__` 配置 PostgreSQL，`AUTH__` 和 `REDIS__` 配置鉴权相关依赖。设置任一 `DB__` 变量就会启用数据库配置校验。不要提交 `.env.local` 或 `.secrets/`。

新增变量时同步更新环境清单、[配置解析](src/config.js)、[配置测试](test/unit/config.test.js)和[配置说明](docs/configuration.md)，明确默认值及缺失、非法输入的处理方式。

### 数据库迁移

表结构变化用 dbmate 新增 SQL 迁移。先核对[表归属](db/ownership.js)和目标开发实例。共享库只迁移自有表，外部表只声明依赖并预检。表结构方案确认后，按[迁移工作单](docs/templates/migration.md)操作。

1. 用 `npm run db:new -- <小写名称>` 创建迁移并编写 SQL。已发布的迁移保持不变。
2. 用 `npm run db:migrate` 应用迁移，再用 `npm run db:status` 确认待执行数为零。核对自动导出的 [schema.sql](db/schema.sql)，不要手改。
3. 独立库新增表要同步[测试清表清单](test/helpers/database.js)。在专用测试库验证空库建表和已有数据升级，禁止在开发库执行测试清表。

具体命名、共享库预检和恢复步骤见[数据库指南](docs/database.md)。交给 AI 执行时使用 [add-migration](.agents/skills/add-migration/SKILL.md)。

## 常用命令

| 命令                       | 用途                                                                 |
| -------------------------- | -------------------------------------------------------------------- |
| `npm run dev`              | 加载本地配置，监听源码变化                                           |
| `npm run db:new -- <名称>` | 新建数据库迁移                                                       |
| `npm run check`            | 检查代码、格式、文档、错误码、迁移和契约                             |
| `npm test`                 | 运行单元和 HTTP 测试                                                 |
| `npm run test:integration` | 使用专用 PostgreSQL 和 Redis 串行验证                                |
| `npm run test:contract`    | 检查契约。未接入时仅检查内部规范，草稿只做预检                       |
| `npm run verify`           | 提交前运行静态检查、快速测试、覆盖率和集成测试。契约变更另跑契约测试 |

## 文档与相关项目

- 开发前查阅[开发指南](docs/development.md)和[鉴权说明](docs/authentication.md)。
- 前后端协作时查阅 [React 脚手架](https://github.com/protocolvii/react-boilerplate-ai-ready)、[契约开发与验收](docs/contract-development.md)和[测试指南](docs/testing.md)。
- 上线前按[部署手册](docs/deployment.md)验证镜像和探针。登录限流与并发保护需自行配置，反向代理部署要核对 `APP__TRUST_PROXY`。
