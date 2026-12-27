# 2026-12-27 撤下内置登录保护，保留代理信任配置

## 目标

按用户要求：上线前不想被内置限流/并发保护卡住，登录保护暂不内置，留到部署时按情况选。

## 完成了什么

- 移除内置登录保护：按 (ip, username) 的固定窗口限流、Argon2id 进程内并发上限及三项配置（`AUTH__LOGIN_ATTEMPTS`、`AUTH__LOGIN_WINDOW_MS`、`AUTH__HASH_CONCURRENCY`），对应测试与文档同步删除。
- 新增 `APP__TRUST_PROXY`（默认 false；`true`、跳数 0–10 或可信地址/CIDR/`loopback`/`linklocal`/`uniquelocal`）：接入 Fastify `trustProxy`，让反代后 `request.ip` 取真实客户端地址，供登录审计与 `last_login_ip` 使用；测试覆盖默认不信任与配置后取 `X-Forwarded-For`。
- 文档注明：登录限流与散列并发保护暂不内置，上线前按部署情况选用网关限流或应用侧方案。

## 没做完 / 明确没做

- 登录限流与散列并发保护（已撤回，留待上线前评估）。
- 新业务接口契约严格度提升、依赖预检补齐 INSERT 默认值/必填列（审查时明确跳过）。

## 关键决策

- 登录保护暂不内置（用户拍板）：内置默认值可能在上线时变成限制，改成上线前按部署环境选择。
- 保留 `APP__TRUST_PROXY`：反代下审计 IP 与以后限流都需要真实客户端地址。

## 试过但放弃

- 内置进程内限流 + 散列并发上限（默认 2 / 5 次每分钟）：默认值保守，上线负载下可能误伤。

## 坑

- 反代后不配 `APP__TRUST_PROXY` 时 `request.ip` 是代理地址：老版本审计与 `last_login_ip` 都记成代理 IP。

## 复现入口

- `npm run verify`（快速 62、集成 21）、`npm run test:smoke`、`npm run test:smoke:image`。

## 验证到哪一步

- `verify` 通过（覆盖率行 92.29 / 分支 91.70 / 函数 90.18）；烟雾与镜像冒烟通过。
