# 契约接入与验收

默认不接入。保留 contracts/error-codes.yaml 即可运行全部开发检查。启动只读本地代码和运行配置，生产无需契约、测试夹具或开发依赖。响应 Schema 留在域内 schemas.js，禁止注册 schema.response。

## 归属、起草与移交

按维护方确定整仓角色。本仓维护唯一源时用 origin，其他仓库维护唯一源时用 upstream。无契约时不声明角色，按已确认需求和内部接口规范开发。在 [决策记录](../DECISIONS.md)写明维护者和依据，在 README 公布入口，接入后与 CONTRACT.yaml 保持一致。

与配套前端协作时，以五个[鉴权和用户接口](authentication.md)的契约与实现一致为验收目标。前端对齐契约后，后端同步指定提交，逐项核对请求、响应、错误码和副作用，处理差异后再运行契约检查与验收测试。

接入契约后，新接口由源维护者先起草 OpenAPI、规则与验收例子，再实现。存量接口可先实现后补契约，按实际请求、响应和副作用逐项核对。一次变更交付实现、契约、测试和文档。向消费者提供[契约目录](../contracts/README.md)的版本或提交、变更操作清单、状态与冻结范围。实现记录只链接定义并说明差异。

两端已有草稿时按 operationId 对齐方法、路径、身份、参数、响应、错误码与副作用。单列缺项、疑似改名及共享组件差异，双方逐项确认后合入唯一源，另一份停止独立维护。

前端初稿移交后端时，记录交接提交与版本，由前端确认停止写入，后端在未接入的工作区以 origin 草稿承接核对后的定义，更新来源和交付入口，消费者切换到新源。已有 upstream 锁时须单独审批迁移并保留旧基线，常规同步和初始化均不能切换角色。移交不自动冻结。

## 三种工作方式

- 无声明时，`npm run test:contract` 报告「未接入外部契约」，检查登记表、生成文件和实际路由。残留未声明的快照会报错。
- 整仓 origin 维护唯一源。仅在尚未接入的工作区，用下列命令试用内置草稿。保留已有项目码登记表。正式采用前填写实际 source，version 须与 info.version 相同。
- 整仓 upstream 提交只读快照。先确认唯一来源、版本和授权，再从已核实的本地 Git 仓库同步。禁止手改或重算锁。

```sh
npm run contract:init
npm run contract:inspect
npm run test:contract
```

以下同步命令适用于未接入或已是同源 upstream 的工作区。参数为本地源仓库和完整提交号。源仓库该提交的 contracts/ 必须声明 origin。

```sh
npm run contract:sync -- "$SOURCE_REPO" "$(git -C "$SOURCE_REPO" rev-parse "$TAG^{commit}")"
npm run error-codes:generate
# 补齐本地实现和测试后再执行
npm run contract:check
npm run test:contract
npm run verify
```

只同步 openapi.yaml、error-codes.yaml、modules 和 examples 下的单层 Markdown 及 CONTRACT.yaml。内置模块要求 modules/auth.md 和 examples/auth.md。同步只校验源文件完整性、格式、角色、来源、锁及项目码兼容性，允许先接收尚未实现的操作。新增项目码须名称和号码唯一且避开系统保留范围。已有项改义、改号、删除或号码冲突会列出差异并停止，受管文件删除也需回源协调，禁止自动重编号。同步后更新生成物。实现一致性由 contract:check 与 test:contract 在合入前把关。系统码沿用 docs/system-error-codes.json，生成物按 README 检查。不要在 source 里写入凭据。

同步时先在同级临时目录写入完整快照并回读校验，再将旧目录移到临时目录的 previous 并把新目录移入原位。切换失败时恢复旧目录，可直接重试。两次改名之间路径短暂不可用，避免并发读写。若进程被强杀且 contracts 缺失，确认同步已停止后将 .contract-sync-*/previous 移回 contracts，再运行 `npm run contract:inspect`。

同步校验源声明的 tag（如有）指向所选 commit，记录来源、版本、完整 commit、pulled_at 和 SHA-256。离线检查覆盖文件内容与声明元数据，Git 基线额外防止撤销只读角色、更换来源或同一提交换锁。摘要不证明来源身份。合入前从可信源复核提交与 tag，审查锁文件变化。默认与 HEAD 对比，CI 设置 CONTRACT_BASE 为合入前目标分支提交，另用 MIGRATIONS_BASE 指向上次发布提交以保护迁移历史。两者独立，需获取对应 Git 对象，见 [CI 示例](../README.md)。远程不可用时明确记录未核验。

## 契约 YAML

开发工具用 `yaml@2.9.1` 按 YAML 1.2 Core Schema 读取 CONTRACT.yaml、openapi.yaml 和 error-codes.yaml。每个文件只允许一个文档，支持注释、块状映射和列表、行内集合、单双引号、普通字符串及原有 JSON 写法。生产运行时不解析契约。

只接受 JSON 兼容数据。映射键必须是唯一字符串，响应状态码写成 `'200'`。普通值按核心类型解析，例如 `status: draft` 是字符串，`required: true` 是布尔值。需要保留为字符串的数字、布尔值或空值请加引号，例如 `version: '1.0'`。

- 每个文件最多 1 MiB（UTF-8，1,048,576 字节），最多 64 层（根为第 1 层）、50,000 个节点（含集合、键和值）。
- 禁止锚点、别名、`<<` 合并键、自定义标签、非核心类型和非有限数字。任何层级都禁止 `__proto__`、`constructor` 和 `prototype` 键。
- 解析警告也会中止检查。同步保留 OpenAPI 原文，修改注释或排版也会影响快照摘要。

## 状态和体检

参考 [角色示例](../test/fixtures/origin/CONTRACT.yaml)。draft 仅预检。业务决定明确、跨端无已知冲突、验收可复现、影响范围和授权明确后，由源维护者确认 frozen、tag 和 scope（冻结的 operationId 数组）。工具不会自动冻结。变更时先用 `npm run contract:inspect` 对比上次提交，核对新增、删除、改名、共享组件和受影响的冻结操作，按域局部修改。

路由必须按业务域拆成 src/routes/health.js、authorizations.js、user.js 等，index.js 只做显式注册。业务路由 config 声明唯一 operationId 和 scope，公开操作用 null。鉴权仍由 controller 首行显式执行。检查 full 模式实际路由，排除自动 HEAD。仅[白名单](../scripts/contract/routes.js)中的 GET /health/live、GET /health/ready 和后端示例 GET /hello 双向忽略。普通业务路由禁止 `contract: false`，在 full 分支外注册。OpenAPI 3.1 的 security 使用空数组或 bearer 角色数组。

`npm run check` 含静态契约检查。`npm run test:contract` 在已接入时串行运行真实集成套件，需 Docker 和 dbmate。`npm run verify` 无论角色均运行静态、单元、HTTP、覆盖率及集成检查，复用同一轮集成做契约对照。单跑业务验收用 `npm run test:integration`。测试库的锁、身份校验与清表见[数据库约定](database.md)。

## 检查边界

静态检查覆盖方法、路径、参数名与必填、身份、成功状态和错误码。支持文档内组件引用，Schema 用 Ajv 2020，禁止默认值、转换和删除字段。错误结构显式声明必填 errcode 和 errmsg，按状态使用 const 或 enum。系统和项目码不得混用。[契约助手](../test/helpers/contract.js)按方法与路径段匹配，静态段优先。支持任意命名的完整路径段、URL 或 inject 的 query 参数和大小写不敏感的 header，校验必填与可选值。按参数 Schema 反序列化后校验，JSON 请求体不转换。响应核对状态和 JSON，注销与改密检查 204 空体。

业务规则由人审查，验收例子 A1–A5 对应 test/integration/auth.test.js 中的登录、并发刷新、跨会话、撤销失败与改密失败用例。新增操作时同步补充域规格、独立数据和副作用断言，新参数序列化方式须先扩展助手并补正反例。工具不执行任意 Markdown，也不证明两个 Schema 对所有输入等价。

## 审查与写入边界

先读[目录说明](../contracts/README.md)，运行 `npm run contract:inspect` 和 `npm run contract:check`。只读审查到此只做比对，列出缺件、来源可信度、操作差异、冻结冲突和待决项。不复制草稿、不运行同步、不写记录。无契约时用确认需求和[内部协议](api-conventions.md)开发。契约文件统一由[解析入口](../scripts/contract/parse.js)读取。

origin 获准写入时先追踪路径、引用组件和所有使用方，局部补丁同步规格、OpenAPI、例子、错误码、实现与测试，不整份重排。冻结须明确要求，并逐项确认以下条件。

1. 业务决定和默认值已写入规格，示例与规则分开。
2. 页面请求、Mock、错误处理与契约无已知冲突。
3. 关键成功与失败均可复现。
4. 操作差异和共享结构影响已列全。
5. 冻结范围和授权明确。

冻结后按上次冻结基线局部重审，通知受影响使用方。跨仓变更未获授权时列出交接项。upstream 冲突交还源维护者，禁止修改本地快照迁就实现。
