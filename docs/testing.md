# 测试与验收

使用 node:test、node:assert/strict 和内置 mock。预期来自确认过的规则或固定向量，禁止以被测操作生成自己的前置数据或预期值。

| 入口                       | 承担的验证                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run check`            | ESLint、Prettier、指南与结构、项目码、迁移、实际路由与契约                                      |
| `npm run test:unit`        | 转换、权限集合、事务失败、时钟和过期边界。固定时钟覆盖跨日和闰日                                |
| `npm run test:http`        | 用 [buildApp](../src/app.js) 与 app.inject 测协议、拒绝路径、响应白名单和日志。用替身隔离数据库 |
| `npm run test:integration` | 真实 PostgreSQL、Redis，验证锁、并发、幂等、约束、事务和撤销副作用                              |
| `npm run test:contract`    | 按[接入状态](contract-development.md)对照快照和真实行为。未接入只查内部规则                     |
| `npm run test:smoke`       | 现有入口与日志测试子集，范围见[脚本](../package.json)                                           |
| `npm run verify`           | 静态检查、`npm test`（单元和 HTTP）、覆盖率、集成                                               |

`npm run test:coverage` 只统计快速测试，行与函数各至少 80%，分支至少 70%，[清单检查](../scripts/check-coverage.js)防止漏算源文件。失败先定位缺失场景，不降低阈值、删除断言、跳过或自动刷新快照。

## 写一个用例

参照[HTTP 示例](../test/http/auth.test.js)用 t.after 关闭 app，独立注入失败依赖并断言没有业务写入。文件用临时目录并清理。真实进程用端口 0，等待就绪信号，避免固定延时。日志用内存流逐行解析并放入可识别的假秘密检查泄漏。

按[数据库保护规则](database.md)从[测试入口](../scripts/test-db.js)串行运行，禁止并行共享库或回退开发连接。参照[集成示例](../test/integration/auth.test.js)用 [createTestDatabase](../test/helpers/database.js) 创建池，每例前 resetDatabase，再用独立 SQL 或 fixture 准备多个身份和边界状态。断言响应后单独回查持久化、审计和缓存。失败验证原值保留，结束关闭自建连接。

共享模式在专用容器内按[数据库约定](database.md)准备 app 和基线，执行只读依赖预检，再重复迁移并对比自有快照。测试角色不能替代发布前的真实运行角色。共享用例在测试容器内另建临时库并清理，覆盖缺失 schema、空目录、版本隔离、基线漂移、权限和发布入口。共享模式下完整鉴权套件和镜像冒烟另建独立临时库，应用原有迁移，无需把四张账号表放入外挂基线。verify 用有效、过期、撤销及权限不足的令牌访问测试业务路由，并检查断线和标记丢失时返回 503。

双模式验收在独立项目执行 `CI=1 npm run test:integration`。另在共享项目按归属配置 service-migrations、基线和依赖，先用开发容器迁移导出自有快照，再运行 `npm run test:integration`。两个入口均执行全部集成文件。

## 何时升级

工作树需要并发时先隔离 Compose 项目和端口。约 20–30 个文件、200–300 例或热启动超过 30–60 秒时评估固定分组库，再考虑每文件独立库。重复迁移占总耗时 20–30% 时评估模板克隆。当前不用默认事务回滚隔离、Testcontainers 或 PGlite。契约验收使用 Ajv 和普通 Node 用例，出现第二种后端语言或跨端对账需求后再评估公共黑盒执行器和跨语言 fixture。

## 部署冒烟

测试项目和锁均使用仓库目录名及规范化绝对路径的 8 位十六进制摘要，详见[测试库](database.md)。

`npm run test:smoke` 用真实 Node 子进程检查启动、缺配置、脱敏、探针、请求标识、JSON Lines、信号和超时退出。`npm run test:smoke:image` 经同一测试库入口，使用独立的 node-ai-backend-image-test-<仓库目录名>-<路径摘要> 项目和临时标签，运行[镜像测试](../test/image/smoke.js)。每次重建该项目的卷，动态映射端口，验证双 worker 刷新竞争、依赖中断恢复、在途登录完成、正常与超时退出和日志隔离。需本地 Docker 可挂载系统临时目录。发布顺序见[部署手册](deployment.md)。
