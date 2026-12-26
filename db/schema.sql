\restrict PQksSikPhwr0vZliUMjRIOGBOs8P74bJH14jmK6ngppCbg2DdjI13NJc9vRxFlR

-- Dumped from database version 19.0 (Debian 19.0-2.pgdg13+1)
-- Dumped by pg_dump version 19.0 (Debian 19.0-2.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: app; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA app;


--
-- Name: SCHEMA app; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA app IS '应用业务表';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: authorizations; Type: TABLE; Schema: app; Owner: -
--

CREATE TABLE app.authorizations (
    id integer NOT NULL,
    uuid uuid NOT NULL,
    user_id integer NOT NULL,
    refresh_jti uuid NOT NULL,
    refresh_exp timestamp with time zone NOT NULL,
    access_jti uuid NOT NULL,
    access_exp timestamp with time zone NOT NULL,
    is_del smallint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_authorizations_del CHECK ((is_del = ANY (ARRAY[0, 1])))
);


--
-- Name: TABLE authorizations; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON TABLE app.authorizations IS '独立登录会话，令牌到期时间为 JWT exp 对应的绝对时刻';


--
-- Name: COLUMN authorizations.user_id; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.authorizations.user_id IS '员工主键';


--
-- Name: COLUMN authorizations.refresh_jti; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.authorizations.refresh_jti IS '当前刷新标识，每次刷新替换';


--
-- Name: COLUMN authorizations.access_jti; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.authorizations.access_jti IS '当前访问标识，撤销时写入黑名单';


--
-- Name: COLUMN authorizations.is_del; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.authorizations.is_del IS '0 未撤销，1 已撤销';


--
-- Name: authorizations_blacklist; Type: TABLE; Schema: app; Owner: -
--

CREATE TABLE app.authorizations_blacklist (
    id bigint NOT NULL,
    user_id integer NOT NULL,
    auth_uuid uuid NOT NULL,
    access_jti uuid NOT NULL,
    access_exp timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE authorizations_blacklist; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON TABLE app.authorizations_blacklist IS '只追加的访问令牌撤销审计';


--
-- Name: COLUMN authorizations_blacklist.auth_uuid; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.authorizations_blacklist.auth_uuid IS '所属会话 UUID';


--
-- Name: COLUMN authorizations_blacklist.access_exp; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.authorizations_blacklist.access_exp IS 'Redis 恢复时沿用的原始到期时刻';


--
-- Name: authorizations_blacklist_id_seq; Type: SEQUENCE; Schema: app; Owner: -
--

ALTER TABLE app.authorizations_blacklist ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME app.authorizations_blacklist_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: authorizations_id_seq; Type: SEQUENCE; Schema: app; Owner: -
--

ALTER TABLE app.authorizations ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME app.authorizations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: authorizations_logs; Type: TABLE; Schema: app; Owner: -
--

CREATE TABLE app.authorizations_logs (
    id bigint NOT NULL,
    user_id integer,
    auth_uuid uuid,
    event text NOT NULL,
    client_ip inet NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_logs_event CHECK ((event = ANY (ARRAY['login'::text, 'denied'::text, 'refresh'::text, 'logout'::text, 'password'::text])))
);


--
-- Name: TABLE authorizations_logs; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON TABLE app.authorizations_logs IS '只追加的员工鉴权事件';


--
-- Name: COLUMN authorizations_logs.user_id; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.authorizations_logs.user_id IS '未识别账号时为空';


--
-- Name: COLUMN authorizations_logs.event; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.authorizations_logs.event IS '登录、拒绝登录、刷新、注销、改密';


--
-- Name: authorizations_logs_id_seq; Type: SEQUENCE; Schema: app; Owner: -
--

ALTER TABLE app.authorizations_logs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME app.authorizations_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: users; Type: TABLE; Schema: app; Owner: -
--

CREATE TABLE app.users (
    id integer NOT NULL,
    uuid uuid DEFAULT gen_random_uuid() NOT NULL,
    username text NOT NULL,
    password_hash text NOT NULL,
    mobile text,
    user_type smallint DEFAULT 0 NOT NULL,
    is_enabled smallint DEFAULT 1 NOT NULL,
    is_del smallint DEFAULT 0 NOT NULL,
    last_login_time timestamp with time zone,
    last_login_ip inet,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_users_del CHECK ((is_del = ANY (ARRAY[0, 1]))),
    CONSTRAINT ck_users_enabled CHECK ((is_enabled = ANY (ARRAY[0, 1]))),
    CONSTRAINT ck_users_hash CHECK ((password_hash ~~ '$argon2id$%'::text)),
    CONSTRAINT ck_users_name CHECK (((length(username) >= 1) AND (length(username) <= 100))),
    CONSTRAINT ck_users_type CHECK ((user_type = ANY (ARRAY[0, 10])))
);


--
-- Name: TABLE users; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON TABLE app.users IS '员工账号';


--
-- Name: COLUMN users.password_hash; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.users.password_hash IS '完整 Argon2id PHC，含参数和随机盐';


--
-- Name: COLUMN users.user_type; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.users.user_type IS '0 普通员工，10 管理员';


--
-- Name: COLUMN users.is_enabled; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.users.is_enabled IS '1 启用，0 禁用';


--
-- Name: COLUMN users.is_del; Type: COMMENT; Schema: app; Owner: -
--

COMMENT ON COLUMN app.users.is_del IS '0 正常，1 已删除';


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: app; Owner: -
--

ALTER TABLE app.users ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME app.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version character varying NOT NULL
);


--
-- Name: authorizations pk_authorizations; Type: CONSTRAINT; Schema: app; Owner: -
--

ALTER TABLE ONLY app.authorizations
    ADD CONSTRAINT pk_authorizations PRIMARY KEY (id);


--
-- Name: authorizations_blacklist pk_authorizations_blacklist; Type: CONSTRAINT; Schema: app; Owner: -
--

ALTER TABLE ONLY app.authorizations_blacklist
    ADD CONSTRAINT pk_authorizations_blacklist PRIMARY KEY (id);


--
-- Name: authorizations_logs pk_authorizations_logs; Type: CONSTRAINT; Schema: app; Owner: -
--

ALTER TABLE ONLY app.authorizations_logs
    ADD CONSTRAINT pk_authorizations_logs PRIMARY KEY (id);


--
-- Name: users pk_users; Type: CONSTRAINT; Schema: app; Owner: -
--

ALTER TABLE ONLY app.users
    ADD CONSTRAINT pk_users PRIMARY KEY (id);


--
-- Name: authorizations_blacklist uk_blacklist_jti; Type: CONSTRAINT; Schema: app; Owner: -
--

ALTER TABLE ONLY app.authorizations_blacklist
    ADD CONSTRAINT uk_blacklist_jti UNIQUE (access_jti);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: idx_authorizations_user; Type: INDEX; Schema: app; Owner: -
--

CREATE INDEX idx_authorizations_user ON app.authorizations USING btree (user_id) WHERE (is_del = 0);


--
-- Name: idx_blacklist_exp; Type: INDEX; Schema: app; Owner: -
--

CREATE INDEX idx_blacklist_exp ON app.authorizations_blacklist USING btree (access_exp);


--
-- Name: idx_logs_user_time; Type: INDEX; Schema: app; Owner: -
--

CREATE INDEX idx_logs_user_time ON app.authorizations_logs USING btree (user_id, created_at);


--
-- Name: uk_authorizations_access; Type: INDEX; Schema: app; Owner: -
--

CREATE UNIQUE INDEX uk_authorizations_access ON app.authorizations USING btree (access_jti) WHERE (is_del = 0);


--
-- Name: uk_authorizations_refresh; Type: INDEX; Schema: app; Owner: -
--

CREATE UNIQUE INDEX uk_authorizations_refresh ON app.authorizations USING btree (refresh_jti) WHERE (is_del = 0);


--
-- Name: uk_authorizations_uuid; Type: INDEX; Schema: app; Owner: -
--

CREATE UNIQUE INDEX uk_authorizations_uuid ON app.authorizations USING btree (uuid) WHERE (is_del = 0);


--
-- Name: uk_users_username; Type: INDEX; Schema: app; Owner: -
--

CREATE UNIQUE INDEX uk_users_username ON app.users USING btree (username) WHERE (is_del = 0);


--
-- Name: uk_users_uuid; Type: INDEX; Schema: app; Owner: -
--

CREATE UNIQUE INDEX uk_users_uuid ON app.users USING btree (uuid) WHERE (is_del = 0);


--
-- PostgreSQL database dump complete
--

\unrestrict PQksSikPhwr0vZliUMjRIOGBOs8P74bJH14jmK6ngppCbg2DdjI13NJc9vRxFlR


--
-- Dbmate schema migrations
--

INSERT INTO public.schema_migrations (version) VALUES
    ('20261226182323'),
    ('20261226183649');
