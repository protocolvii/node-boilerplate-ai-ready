---
name: project-init
description: 新建项目、复制模板或首次接手时确认决策并初始化工作区。不用于日常开发或只读咨询。
---

先读[根目录开发约定](../../../AGENTS.md)。

## 输入检查

按[项目初始化](../../../docs/development.md#项目初始化)核对 README、决策记录、现有契约和配置。确认整仓契约归属、AUTH__MODE 和 [表归属](../../../db/ownership.js)。已有冲突先核实，未接入且归属未定时保持无契约。不得代选，未确认的事项暂停相关操作，不覆盖本地配置。

## 执行步骤

1. 检查 Git 工作区与 HEAD。无历史按初始化章节建立首次基线，由负责人手动提交，禁止自动提交。核对 Node、Docker Compose、dbmate 后运行 `npm ci` 和 `npm run contract:inspect`，按确认结果记录选择和理由。
2. standalone 使用独立迁移，shared 先核对 owned、external 和外部测试基线，只迁移自有表。按[鉴权说明](../../../docs/authentication.md)写入 .env.local，先指定 AUTH__MODE。脚本缺省 full 不代表已获批准。
3. 依次运行 `npm run dev:setup`、`npm run deps:up`，确认开发实例后运行 `npm run db:migrate`、`npm run dev`。verify 核对签发方密钥和 Redis，只有 full 需要初始化管理员。

## 验证

运行 `npm run check` 和 `npm run db:status`，核对存活、就绪与请求标识。草稿只报告预检。

## 交付

报告基线、决策依据、配置缺口、迁移结果、服务状态和未决项，不披露凭据。
