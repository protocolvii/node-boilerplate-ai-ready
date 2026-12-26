-- migrate:up
CREATE SCHEMA app;
COMMENT ON SCHEMA app IS '应用业务表';

-- migrate:down
DROP SCHEMA app RESTRICT;
