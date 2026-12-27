---
name: add-migration
description: 建表、改表、调整索引或约束、版本化数据修正时使用。不用于普通业务写入或只读查询。
---

先读[根目录开发约定](../../../AGENTS.md)。

## 输入检查

第一步查 [schema.sql](../../../db/schema.sql) 与目标库 information_schema.columns，按名称、类型和含义排查已有字段及同义列。已有则评估复用、回填或变更，避免重复加列。

读[数据库约定](../../../docs/database.md)、[迁移历史](../../../db/migrations/)和[当前结构](../../../db/schema.sql)。核实业务依据、目标实例、旧数据、兼容窗口与恢复条件。方向未批、目标不明或不可逆操作未授权时暂停对应写入。

按 `db/ownership.js` 分流，排查 app 下同名表、索引和版本表冲突。

- standalone 自有表使用 `db/migrations/`。
- shared 自有表先核对 owned，使用 `db/service-migrations/`，迁移后核对未声明表。
- shared external 停止本仓迁移，交给归属方。确认上游变更后仅同步依赖声明和本地基线。有外部依赖时须先安全注入实际运行角色的 DATABASE_URL，再运行 `npm run check:db-deps`，不能用迁移角色代验。

## 执行步骤

先选兼容顺序。加列先允许旧写入，再上线兼容读写并分批回填。纯回填只做带筛选条件的幂等数据修正，核对影响行数、重试和恢复来源。收紧约束先排除旧写入，再核对空值、重复和历史异常，验证通过后另发迁移。

1. 按[迁移工作单](../../../docs/templates/migration.md)用 `npm run db:new -- create_note` 创建 dbmate 新迁移，替换示例名称。保留已发布文件。
2. 遵循建表规则（表名单数、同领域以领域名开头、外键列 `<表名>_id`），检查回填、约束生效顺序和锁。共享模式按需更新 owned 声明，独立模式更新[测试清表清单](../../../test/helpers/database.js)、fixture 和兼容用例。
3. 对已确认开发实例执行 `npm run db:migrate` 和 `npm run db:status`，核对自动导出的结构差异。需要重导时用 `npm run db:dump`。

## 验证

按工作单逐项验证空库、上版带数据升级、重复迁移与适用的回退再迁移。运行 `npm run check:migrations`、`npm run test:integration` 和 `npm run verify`，区分自动与另行验证的项目。

## 交付

列出版本、受影响数据、兼容期、恢复办法、实际结果和未验证风险。
