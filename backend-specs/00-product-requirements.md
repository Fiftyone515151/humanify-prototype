# 00 — 产品需求

## 1. 产品目标

Humanify 将一次真实工作对话转化为两类可复用资产：可重复执行的方法（Skill）和经证据确认的事实（Knowledge）。下一次任务必须能在授权范围内真正复用二者，而不是只展示保存成功。

v1 成功标准是一个可演示、可审计的闭环：首次任务 → 候选提取 → 人工确认 → 第二个不同输入复用 Skill → 输出通过质量检查 → Skill 获得可发布资格。

## 2. 角色与权限

| 角色 | 能力 |
|---|---|
| Employee | 管理自己的 internal task；访问自己所属项目；创建个人 Skill；确认自己任务产生的候选；使用个人及组织 Skill。 |
| Admin | Employee 全部能力；管理客户、项目、成员和邀请；查看组织汇总；发布/撤回组织 Skill；执行治理操作。 |
| Workflow service | 仅凭内部绑定处理指定 operation；不能绕过 tenant、owner、project 和 evidence 校验。 |

Employee 不能因为知道资源 ID 而获得访问权。Admin 跨用户访问仅限本组织，并产生审计事件。

## 3. 功能需求

- **REQ-001 身份与租户隔离**：所有非公开 API 必须解析当前用户，并将组织 ID 作为每次资源查询的必要条件。
- **REQ-002 创建任务**：用户可创建 internal 或 client task；client task 必须选择同组织客户及用户有权访问的项目。
- **REQ-003 异步文件处理**：每个任务最多 5 个文件、单文件最多 20 MiB；支持 PDF、DOCX、XLSX、CSV、TXT、MD；上传后异步提取、切片并建立检索索引。
- **REQ-004 澄清**：首条有效用户消息触发 2–4 个结构化问题；用户回答后进入正常执行。
- **REQ-005 流式对话**：正常回复以真实增量流返回；断开连接不丢失最终消息、usage 或错误状态。
- **REQ-006 异步结束任务**：Finish Task 返回 operation；工作流生成一个 review draft，并可安全重试。
- **REQ-007 对话提取 Skill**：只有完成了有效工作过程的任务才生成 Skill candidate；定义必须是通用方法，不能包含客户身份或本次输入事实。
- **REQ-008 提取 Knowledge**：候选必须包含作用域、陈述、置信度和至少一个可解析证据；模型输出本身不能单独作为事实证据。
- **REQ-009 原子确认**：用户对 Skill 和 Knowledge 的批准/拒绝必须在一个 D1 原子批次内完成；重复提交返回同一结果。
- **REQ-010 独立生成 Skill**：用户可从自然语言描述及可选文件生成 Skill draft，预览、编辑并保存为个人 Skill。
- **REQ-011 固定版本执行**：使用 Skill 创建任务时必须绑定不可变的 `skillVersionId`；执行加载该版本的步骤、输入要求、输出合同和质量检查。
- **REQ-012 跨输入验证**：Skill 必须至少有一次来自不同 conversation、不同输入指纹的成功 validation run，才获得 `validated` 状态。
- **REQ-013 组织发布**：只有 owner 或 admin 可请求发布；只有 validated Skill 可成为 organization visibility；最终发布由 admin 完成。
- **REQ-014 授权 RAG**：检索先做访问过滤再排名，只返回当前任务可访问的 Knowledge 和 Source chunks，并记录 retrieval trace。
- **REQ-015 Token 与成本**：记录每次 provider attempt 的准确 usage、估算状态、价格快照、所属 task/skill run 和唯一类别。
- **REQ-016 Operation 恢复**：客户端可通过 operation API 恢复上传、finish、Skill generation 和 validation 的进度及最终结果。
- **REQ-017 审计**：权限、确认、发布、撤回、删除、管理员读取和关键配置变更必须产生不可变审计事件。
- **REQ-018 删除与保留**：支持 task/source/Skill/Knowledge 的授权删除；数据库状态与 R2 清理通过可重试补偿保持最终一致。
- **REQ-019 用量与管理视图**：用户查看自己的 Chats/Skills 用量；admin 查看组织成员汇总，但不得通过汇总接口读取无权查看的正文。
- **REQ-020 输出边界**：v1 生成结构化 JSON 和 Markdown；二进制办公文档生成不在核心范围。

## 4. 不变量

- **INV-001**：任何跨组织读取或写入结果必须为不存在或拒绝，不能泄露资源是否存在。
- **INV-002**：internal conversation 仅 owner 和本组织 admin 可访问；client conversation 仅 owner、项目成员和本组织 admin 可访问。
- **INV-003**：Skill Version 创建后不可修改；编辑创建新版本。
- **INV-004**：只有 `confirmed` Knowledge 可进入检索；candidate、rejected、superseded 不得进入生成上下文。
- **INV-005**：任意统计窗口内 `Total tokens = Chats tokens + Skills tokens`，单次 provider attempt 只能属于一个类别。
- **INV-006**：confirmed Knowledge 的每个 evidence locator 必须解析到仍存在且同授权范围的 message 或 source chunk。
- **INV-007**：相同 operation type、resource 和 idempotency key 最多产生一个业务结果。
- **INV-008**：organization Skill 必须具备成功 validation run，且发布行为有 admin 审计记录。
- **INV-009**：scope、client、project 组合合法：company 不带 client/project；account 必须带 client 不带 project；project 必须同时带匹配的 client/project。
- **INV-010**：API、日志、审计 metadata 和健康检查不得返回 secret。

## 5. 范围边界

v1 包含 Google OAuth、单组织多用户、客户/项目权限、对话、文件、Skill、Knowledge、RAG、用量和 admin 基础治理。不包含公开 Skill 市场、多组织共享、实时多人共同编辑、外部网页自动抓取、Vectorize 强依赖及 PPTX/DOCX 生成。

## 6. 当前实现与迁移

当前接口和前端页面作为兼容基线。已有同步 upload/finish 在过渡发布中可以继续响应，但新前端必须使用 operation 合同；过渡期结束后同步分支删除。旧 `conversation.skill_id` 经迁移解析到当时最新 active version 并写入 `skill_version_id`；无法解析的任务保留历史展示，但不可继续执行 Skill。

## 7. 产品验收

本文件全部 REQ、INV 必须在 [测试规格](./11-testing-and-acceptance.md) 中有测试，并在 [追踪矩阵](./14-traceability-matrix.md) 中映射到 API、数据表、工作流和安全控制。

