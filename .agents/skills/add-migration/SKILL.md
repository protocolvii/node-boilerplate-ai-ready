---
name: add-migration
description: 建表、改表、调整索引或约束、版本化数据修正时使用。不用于普通业务写入或只读查询。
---

先读[根目录开发约定](../../../AGENTS.md)。

## 输入检查

读[数据库约定](../../../docs/database.md)、[迁移历史](../../../db/migrations/)和[当前结构](../../../db/schema.sql)。核实业务依据、目标实例、旧数据、兼容窗口与恢复条件。方向未批、目标不明或不可逆操作未授权时暂停对应写入。

先查 `db/ownership.js` 和对应迁移目录，排查 app 下同名表、索引和版本表冲突。共享库只迁移 owned，外部表只维护依赖声明及本地基线，运行 `npm run check:db-deps`，迁移后核对未声明表。

## 执行步骤

1. 按[迁移工作单](../../../docs/templates/migration.md)用 `npm run db:new -- create_notes` 创建 dbmate 新迁移，替换示例名称。保留已发布文件。
2. 遵循建表规则（表名单数、同领域以领域名开头、外键列 `<表名>_id`），检查回填、约束生效顺序和锁。共享模式更新 owned 和 external 声明，独立模式更新[测试清表清单](../../../test/helpers/database.js)、fixture 和兼容用例。
3. 对已确认开发实例执行 `npm run db:migrate` 和 `npm run db:status`，核对自动导出的结构差异。需要重导时用 `npm run db:dump`。

## 验证

按工作单逐项验证空库、上版带数据升级、重复迁移与适用的回退再迁移。运行 `npm run check:migrations`、`npm run test:integration` 和 `npm run verify`，区分自动与另行验证的项目。

## 交付

列出版本、受影响数据、兼容期、恢复办法、实际结果和未验证风险。
