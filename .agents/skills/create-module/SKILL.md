---
name: create-module
description: 新增业务域、已有域加接口或修改现有接口时使用。不用于文案、格式、局部配置或无关小修。
---

先读[根目录开发约定](../../../AGENTS.md)。

## 输入检查

按[项目初始化](../../../docs/development.md#项目初始化)核实整仓归属，冲突或未定时暂停依赖该选择的操作。

按[开发指南](../../../docs/development.md)核对需求、授权和契约角色。先读最近的[目标域示例](../../../docs/templates/module.md)，判断能否复用已有域。列出操作、路径、身份、归属、成功结果、失败码和数据变化。

## 执行步骤

先运行 `npm run contract:inspect`。新增域建立四件套和独立路由文件，已有域加接口复用原文件，修改接口先核对旧调用方、兼容期和失败行为，保留旧行为的回归证据。按归属选择一条流程。

- 无契约：先按需求在 `docs/impl/<域>.md` 写接口清单、方法、路径、身份、请求与响应字段、错误码和副作用，再写实现与测试。交付该记录作为唯一手写接口说明，按内部规范验收，不创建契约声明。
- origin：先改 contracts 下的 OpenAPI、模块规则和验收例子，再同步实现与测试。交付版本、操作差异与预检或冻结验收结果，不自动冻结。
- upstream：先由源方起草或修订，确认提交后仅用同步命令更新只读快照和锁。再改本地实现、测试和引用，交付源提交、差异与对照结果。未同步的差异回源处理。

1. 契约有差异时先走[契约审查](../../../.agents/skills/contract-sync/SKILL.md)。需要改表时转[迁移流程](../../../.agents/skills/add-migration/SKILL.md)。
2. 依[分层与命名](../../../docs/architecture.md)完成 schemas、controller、service、model。一个域一个路由文件，在总入口显式注册，核对 operationId 和 scope。普通业务路由放在 full 分支外，禁止 `contract: false`。
3. 按[接口规范](../../../docs/api-conventions.md)核对错误码登记与生成物。检查鉴权、日志白名单、事务和失败副作用。
4. 按[测试指南](../../../docs/testing.md)补独立数据、拒绝用例和真实写入断言。

## 验证

运行 `npm run test:http` 和 `npm run verify`。接入后用[契约助手](../../../test/helpers/contract.js)覆盖路径段、query 和 header，新序列化形式先扩展助手并补正反例。origin 和 upstream 均跑 `npm run contract:check` 和 `npm run test:contract`，区分内部检查与正式验收。

## 交付

有契约时由 OpenAPI 维护接口说明，实现记录仅按版本和 operationId 引用 OpenAPI、规则、例子和项目码，不重复字段表。

更新[实现记录](../../../docs/templates/implementation.md)，报告接口、数据影响、验证证据、缺口和阻塞。
