# 2026-12-27 13:02 · 共享库测试与鉴权分档

共享模式按归属合并清理两组测试副本，每个目标加 ONLY，避免扩展到继承子表。为让精简基线也能执行完整鉴权回归，使用同一测试容器内的独立临时库。首次复用夹具后发布用例仍引用旧库名，改为从已核验的连接池读取，复跑通过。未另行尝试其他方案。

按[测试说明](../testing.md)准备本机 Docker、Node 22 和 dbmate 2.39.0。默认项目执行 `npm run verify`，快速测试 55 项、覆盖率复跑 55 项、集成 16 项通过。`npm run test:smoke` 通过 22 项，`npm run test:smoke:image` 通过 10 项。上述命令退出码均为 0。

临时副本设 shared、服务 device，外部 customer 主键 id 为 integer，基线插入一行测试数据，依赖要求主键唯一及 SELECT。服务迁移建 device 并以 customer_id 引用 customer。使用专用容器生成临时自有快照后执行 `npm run test:integration`，退出码 0，16 项通过。原仓库快照与已发布迁移未改。

未接入外部契约，无待决请求。未连接生产库或发布。接入实际外挂时先核对运行角色权限及签发方密钥、Redis 地址与就绪标记。verify 依赖 full 恢复撤销状态，HS256 密钥仍有签发能力。
