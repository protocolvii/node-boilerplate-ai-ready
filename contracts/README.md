# 契约目录

契约使用 YAML 1.2 Core Schema，限单文档、唯一字符串键和 JSON 兼容数据。响应状态码键加引号，禁止锚点、别名和合并键。大小、深度和节点限制见[契约 YAML](../docs/contract-development.md#契约-yaml)。

默认只使用项目错误码登记表。没有 CONTRACT.yaml 时无需 OpenAPI。系统码沿用只读的 [JSON 快照](../docs/system-error-codes.json)。

接入后先读 CONTRACT.yaml 的整仓角色、来源、版本与冻结范围，再读 openapi.yaml、modules/auth.md 和 examples/auth.md。origin 按域维护，upstream 只允许从确认的来源同步。draft 可预检，frozen 按指定范围验收，冻结后变更先复核受影响操作及共享组件。

[接入、检查与冲突处理](../docs/contract-development.md)

## 接口文档交付

每个版本只有一个权威源。消费者先核对来源、版本或提交及冻结范围，再按 operationId 查阅同一版本的资料。

| 文件             | 用途                                                   |
| ---------------- | ------------------------------------------------------ |
| openapi.yaml     | 权威接口定义，查方法、路径、身份、参数、请求和响应结构 |
| modules/         | 业务规则、默认值、权限边界和副作用                     |
| examples/        | 按成功和失败场景准备数据、复现请求并核对结果           |
| error-codes.yaml | 项目码名称、号码、HTTP 状态与公开含义登记              |

联调时按定义构造请求，用例子核对行为。遇到冲突向唯一源反馈版本、操作和复现步骤，避免在消费端另立定义。
