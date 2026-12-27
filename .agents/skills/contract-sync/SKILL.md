---
name: contract-sync
description: 用于只读审查、接收快照、版本对照及维护本仓契约。不用于无接口变化的内部重构或未经授权的写入。
---

先读[根目录开发约定](../../../AGENTS.md)。

## 输入检查

核对 README、DECISIONS.md 和 contracts/CONTRACT.yaml（如有），按项目决策和实际声明执行。归属未确认或记录冲突时，先核实，不自行选择角色。获准新建 origin 时用 `npm run contract:init`，填写实际来源。

读[契约开发](../../../docs/contract-development.md)和[角色说明](../../../contracts/README.md)。先跑 `npm run contract:inspect`，核对来源、版本、冻结范围和操作差异。区分只读、接收和实现对照授权。

## 执行步骤

1. 只读审查用 `npm run contract:check` 对照路由、Schema、错误码、规格与测试。报告缺件、冲突和待决项后结束，不写任何文件。
2. 无契约时沿用内部规则，不自行建立角色。获准首次接入后按目标角色处理。
3. upstream 仅按文档用 `npm run contract:sync` 接收已确认来源与提交。允许先接收未实现操作和无冲突的新码，更新错误码生成物，合入前用 `npm run contract:check` 对照实现。改义、号码冲突、删除或来源异常时停下报告，禁止手改快照和锁。
4. origin 按已确认规则局部同步受影响资产。冻结后只重审受影响范围，冻结须明确授权并满足文档五项条件，禁止自动冻结。
5. 实现对照只修正授权范围内的本地差异，补独立验收数据和副作用断言。

## 验证

写入后重新体检并跑 `npm run test:contract` 和 `npm run verify`。未接入或草稿只报内部检查或预检。

## 交付

新增操作先由唯一源起草，存量可后补。一次交付实现、契约、测试和接口文档，按版本和 operationId 引用 OpenAPI、规则、例子和项目码，不重复字段表。

列出角色、版本、来源核验边界、操作增删改、冻结影响、验证结果和需回源的问题。
