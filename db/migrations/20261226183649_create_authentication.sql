-- migrate:up
CREATE TABLE app.users (
  id integer GENERATED ALWAYS AS IDENTITY CONSTRAINT pk_users PRIMARY KEY,
  uuid uuid NOT NULL DEFAULT gen_random_uuid(),
  username text NOT NULL CONSTRAINT ck_users_name CHECK (length(username) BETWEEN 1 AND 100),
  password_hash text NOT NULL CONSTRAINT ck_users_hash CHECK (password_hash LIKE '$argon2id$%'),
  mobile text,
  user_type smallint NOT NULL DEFAULT 0 CONSTRAINT ck_users_type CHECK (user_type IN (0,10)),
  is_enabled smallint NOT NULL DEFAULT 1 CONSTRAINT ck_users_enabled CHECK (is_enabled IN (0,1)),
  is_del smallint NOT NULL DEFAULT 0 CONSTRAINT ck_users_del CHECK (is_del IN (0,1)),
  last_login_time timestamptz,
  last_login_ip inet,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uk_users_uuid ON app.users(uuid) WHERE is_del=0;
CREATE UNIQUE INDEX uk_users_username ON app.users(username) WHERE is_del=0;
COMMENT ON TABLE app.users IS '员工账号';
COMMENT ON COLUMN app.users.password_hash IS '完整 Argon2id PHC，含参数和随机盐';
COMMENT ON COLUMN app.users.user_type IS '0 普通员工，10 管理员';
COMMENT ON COLUMN app.users.is_enabled IS '1 启用，0 禁用';
COMMENT ON COLUMN app.users.is_del IS '0 正常，1 已删除';

CREATE TABLE app.authorizations (
  id integer GENERATED ALWAYS AS IDENTITY CONSTRAINT pk_authorizations PRIMARY KEY,
  uuid uuid NOT NULL,
  user_id integer NOT NULL,
  refresh_jti uuid NOT NULL,
  refresh_exp timestamptz NOT NULL,
  access_jti uuid NOT NULL,
  access_exp timestamptz NOT NULL,
  is_del smallint NOT NULL DEFAULT 0 CONSTRAINT ck_authorizations_del CHECK (is_del IN (0,1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uk_authorizations_uuid ON app.authorizations(uuid) WHERE is_del=0;
CREATE UNIQUE INDEX uk_authorizations_refresh ON app.authorizations(refresh_jti) WHERE is_del=0;
CREATE UNIQUE INDEX uk_authorizations_access ON app.authorizations(access_jti) WHERE is_del=0;
CREATE INDEX idx_authorizations_user ON app.authorizations(user_id) WHERE is_del=0;
COMMENT ON TABLE app.authorizations IS '独立登录会话，令牌到期时间为 JWT exp 对应的绝对时刻';
COMMENT ON COLUMN app.authorizations.user_id IS '员工主键';
COMMENT ON COLUMN app.authorizations.refresh_jti IS '当前刷新标识，每次刷新替换';
COMMENT ON COLUMN app.authorizations.access_jti IS '当前访问标识，撤销时写入黑名单';
COMMENT ON COLUMN app.authorizations.is_del IS '0 未撤销，1 已撤销';

CREATE TABLE app.authorizations_blacklist (
  id bigint GENERATED ALWAYS AS IDENTITY CONSTRAINT pk_authorizations_blacklist PRIMARY KEY,
  user_id integer NOT NULL,
  auth_uuid uuid NOT NULL,
  access_jti uuid NOT NULL CONSTRAINT uk_blacklist_jti UNIQUE,
  access_exp timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_blacklist_exp ON app.authorizations_blacklist(access_exp);
COMMENT ON TABLE app.authorizations_blacklist IS '只追加的访问令牌撤销审计';
COMMENT ON COLUMN app.authorizations_blacklist.access_exp IS 'Redis 恢复时沿用的原始到期时刻';
COMMENT ON COLUMN app.authorizations_blacklist.auth_uuid IS '所属会话 UUID';

CREATE TABLE app.authorizations_logs (
  id bigint GENERATED ALWAYS AS IDENTITY CONSTRAINT pk_authorizations_logs PRIMARY KEY,
  user_id integer,
  auth_uuid uuid,
  event text NOT NULL CONSTRAINT ck_logs_event CHECK (event IN ('login','denied','refresh','logout','password')),
  client_ip inet NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_logs_user_time ON app.authorizations_logs(user_id,created_at);
COMMENT ON TABLE app.authorizations_logs IS '只追加的员工鉴权事件';
COMMENT ON COLUMN app.authorizations_logs.event IS '登录、拒绝登录、刷新、注销、改密';
COMMENT ON COLUMN app.authorizations_logs.user_id IS '未识别账号时为空';

-- migrate:down
-- 回退会丢失账号、会话及审计记录。先停服备份，恢复时同步恢复数据并重建缓存。
DROP TABLE app.authorizations_logs, app.authorizations_blacklist, app.authorizations, app.users;
