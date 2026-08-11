# Humanify 后端规格包

状态：Implementation Ready  
基线日期：2026-08-03  
适用仓库：`/Users/mac/ENGIN170e`  
目标运行环境：Cloudflare Workers Paid + D1 + R2 + Workflows

## 1. 目的

本规格包定义 Humanify v1 后端的目标行为、接口、数据模型、安全边界、可靠性机制和验收方式。工程师应当能够仅依赖本规格包和现有前端代码完成后端，不需要自行决定关键产品规则。

当前仓库已有可运行 MVP：Google OAuth、D1、R2、对话、文件提取、DeepSeek 调用、任务结束反思、Skill/Knowledge 保存及 Token 基础统计。目标实现是在保留现有前端主交互的前提下，补全真实 Skill 复用、授权 Knowledge 检索、异步工作流、原子确认、精确用量归因和生产可靠性。

## 2. 阅读顺序

1. [产品需求](./00-product-requirements.md)
2. [系统架构](./01-system-architecture.md)
3. [数据模型与 D1 Schema](./02-data-model-and-d1-schema.md)
4. [API 合同](./03-api-contracts.md)
5. [状态机与 Workflows](./04-state-machines-and-workflows.md)
6. [AI 模型与 Prompt 合同](./05-ai-model-and-prompt-contracts.md)
7. [Knowledge 提取与 RAG](./06-knowledge-extraction-and-rag.md)
8. [Skill 生命周期与验证](./07-skill-lifecycle-and-validation.md)
9. [Token 用量与成本](./08-token-usage-and-cost.md)
10. [安全与数据治理](./09-security-and-data-governance.md)
11. [可靠性与可观测性](./10-reliability-and-observability.md)
12. [测试与验收](./11-testing-and-acceptance.md)
13. [部署与 Runbook](./12-deployment-and-runbook.md)
14. [前后端集成](./13-frontend-backend-integration.md)
15. [追踪矩阵](./14-traceability-matrix.md)

## 3. 规范词与 ID

- “必须”：验收所需，不得省略。
- “应当”：默认实现；只有在保持相同行为且记录原因时才可替换。
- “可以”：可选增强，不影响 v1 验收。
- `REQ-*`：产品需求；`INV-*`：始终成立的不变量；`API-*`：公开接口；`WF-*`：工作流；`SEC-*`：安全控制；`REL-*`：可靠性控制；`TEST-*`：验收测试。
- HTTP JSON 字段使用 `camelCase`；D1 列使用 `snake_case`；时间均为 UTC RFC 3339 字符串；ID 为带实体前缀的 UUID/ULID，例如 `conv_...`。

## 4. 核心术语

- **Task / Conversation**：一次用户工作会话。
- **Source**：用户上传的原文件及其提取结果。
- **Knowledge**：经用户确认、有证据、受作用域授权约束的组织事实。
- **Knowledge Candidate**：尚未确认、不可参与检索的候选事实。
- **Skill**：去除客户事实后的可复用工作方法。
- **Skill Version**：不可变的 Skill 定义快照；执行时必须固定版本。
- **Skill Run**：使用某一 Skill Version 完成一次新任务的记录。
- **Validation Run**：判断 Skill 是否在不同输入上成功复用的验证记录。
- **Operation**：可查询状态的异步动作，映射到一个 Cloudflare Workflow instance。
- **Evidence Locator**：可解析到 message 或 source chunk 的证据位置。

## 5. 实现入口与优先级

实施顺序固定为：权限泄露修复 → schema/migration → Operation/Workflow → Skill 真实执行 → Knowledge 检索 → 原子 Review → 独立 Skill 生成与验证 → Token/可观测性 → 完整测试。

任何实现都必须保持以下事实：前端主体设计不重做；Finance 只能作为验收样例，不能进入通用 schema；密钥只存在于 Cloudflare secrets 或忽略的本地环境文件；第一版产物为 JSON/Markdown。

