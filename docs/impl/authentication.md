# 鉴权与当前用户

当前基线未接入外部契约。[五个操作](../authentication.md)已实现，路由见[会话](../../src/routes/authorizations.js)与[用户](../../src/routes/user.js)。current 只读令牌所属的有效员工。会话通过 user_id 关联 users，以会话 UUID 对外标识。

刷新按旧标识条件更新 authorizations。注销撤销当前会话，改密撤销同账号全部会话。authorizations_blacklist 持久记录撤销，Redis 用于拒绝已撤销令牌，authorizations_logs 记录审计。数据库事务与缓存提交的失败窗口见[鉴权说明](../authentication.md)。

[集成用例](../../test/integration/auth.test.js)覆盖并发刷新、重启恢复、跨会话和写入失败。注销与改密沿用 204 空体，接收外部版本时先核对这一差异。
