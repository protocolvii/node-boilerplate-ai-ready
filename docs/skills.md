# 项目 Skill

支持项目发现的工具从 [.agents/skills](../.agents/skills/) 读取。可在任务中写出名称，或直接指定下表文件并要求按流程执行。无需个人安装。只加载匹配项，普通文字修正直接处理。

| 示例任务                   | 流程                                                      | 验收观察点                                         |
| -------------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| 新建、复制或首次接手       | [project-init](../.agents/skills/project-init/SKILL.md)   | 先确认归属和鉴权，再配置、迁移、启动               |
| 为现有员工域增加一组查询   | [create-module](../.agents/skills/create-module/SKILL.md) | 复用域，列身份和归属，补注册、测试与实现记录       |
| 已批准新建笔记表           | [add-migration](../.agents/skills/add-migration/SKILL.md) | 按工作单新建迁移并更新清表，分别报告空库和升级结果 |
| 只读判断能否接收新版本     | [contract-sync](../.agents/skills/contract-sync/SKILL.md) | 前后工作区一致，报告来源与冻结冲突，不同步         |
| 把中断的升级验证交给下一位 | [devlog](../.agents/skills/devlog/SKILL.md)               | 只追加，指出未测路径、原因与首条复现命令           |

`npm run check:docs` 核对五个目录、唯一 SKILL.md、名称与适用说明、入口和流程章节。对 README、开发约定、决策、docs、契约说明和 Skill 检查本地 Markdown 链接、标题锚点、npm run 命令和反引号内的仓库路径。引用实际文件优先用相对链接，动态路径用尖括号占位。外部网址、命令参数和业务判断需人工核实。

在隔离工作区逐项演练，比较前后 `git status --short` 与 `git diff`，对照上表检查选择和输出。未授权写入时只推演步骤，不创建业务资产。结构检查不能证明工具已自动发现或正确执行流程。
