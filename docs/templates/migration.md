# 迁移工作单

先记录业务依据、批准范围、目标实例、旧数据量、锁影响、新旧代码共存窗口、备份与恢复责任人。按[数据库约定](../database.md)确认开发容器后运行 `npm run db:new -- create_note`。

## 示例 · note

测试空标题、重复有效 UUID、软删后复用。以下为独立练习，勿直接应用于已有业务库。

```sql
-- migrate:up
CREATE TABLE app.note (
  id integer GENERATED ALWAYS AS IDENTITY CONSTRAINT pk_note PRIMARY KEY,
  uuid uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL CONSTRAINT ck_note_title CHECK (length(title) BETWEEN 1 AND 200),
  is_del smallint NOT NULL DEFAULT 0 CONSTRAINT ck_note_del CHECK (is_del IN (0,1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uk_note_uuid ON app.note(uuid) WHERE is_del = 0;
COMMENT ON TABLE app.note IS '笔记';
COMMENT ON COLUMN app.note.title IS '标题，最多 200 个字符';
COMMENT ON COLUMN app.note.is_del IS '0 正常，1 已删除';

-- migrate:down
DROP TABLE app.note;
```

删除表会丢数据，示例回退只适合已确认可销毁的空表。改非空列时先允许旧写入，分批回填，核对空值与重复项，旧写入退出后再收紧约束。数据修正写明筛选条件、预计行数、重试效果与恢复来源。

## 通用检查

- [ ] 先对照结构快照和 information_schema.columns 排查已有列、同义列。纯回填验证范围、重复运行无新增影响和恢复依据。非空收紧前确认旧写入退出、历史空值归零。
- [ ] 核对归属、目录、版本表及 app 下表和索引同名冲突。外部依赖仅更新清单和本地基线，有外部依赖时用运行角色注入 DATABASE_URL 再执行 `npm run check:db-deps`，迁移后核查未声明表。
- [ ] 共享模式核对 owned、external 与未声明表保留，独立模式更新[清表清单](../../test/helpers/database.js)和 fixture。
- [ ] 独立可丢弃的开发环境先应用上版迁移并插入代表性数据，记录主键、条数和关键值。切到新版本执行 `npm run db:migrate`，比对旧行、默认值和约束，验证新旧读写。
- [ ] 再跑迁移和 `npm run db:status`，确认无待执行项。可逆且获准时在隔离环境对最后一条执行 `npm run db:rollback`、核对旧结构、再迁移。不可逆时记录恢复演练结果。
- [ ] `npm run db:dump` 后检查 [schema.sql](../../db/schema.sql) 差异，执行 `npm run check:migrations`。专用测试卷可销毁时用 `CI=1 npm run test:integration` 验证空库全量和重复执行。脚本自动回退只覆盖初始迁移。
