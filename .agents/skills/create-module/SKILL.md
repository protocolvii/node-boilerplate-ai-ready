---
name: create-module
description: 新增业务域、增加接口组或扩展现有域时使用。不用于文案、格式、局部配置或无关小修。
---

先读[根目录开发约定](../../../AGENTS.md)。

## 输入检查

按[开发指南](../../../docs/development.md)核对需求、授权和契约角色。先读最近的[目标域示例](../../../docs/templates/module.md)，判断能否复用已有域。列出操作、路径、身份、归属、成功结果、失败码和数据变化。

## 执行步骤

1. 契约有差异时先走[契约审查](../../../.agents/skills/contract-sync/SKILL.md)。需要改表时转[迁移流程](../../../.agents/skills/add-migration/SKILL.md)。
2. 依[分层与命名](../../../docs/architecture.md)完成 schemas、controller、service、model。一个域一个路由文件，在总入口显式注册，核对 operationId 和 scope。
3. 按[接口规范](../../../docs/api-conventions.md)核对错误码登记与生成物。检查鉴权、日志白名单、事务和失败副作用。
4. 按[测试指南](../../../docs/testing.md)补独立数据、拒绝用例和真实写入断言。

## 验证

运行 `npm run test:http` 和 `npm run verify`。涉及契约再跑 `npm run test:contract`，区分内部检查与正式验收。

## 交付

更新[实现记录](../../../docs/templates/implementation.md)，报告接口、数据影响、验证证据、缺口和阻塞。
