# 01 — 系统架构

## 1. 目标架构

```mermaid
flowchart LR
  UI["Next/vinext frontend"] --> W["Cloudflare Worker API"]
  W --> AUTH["Auth + policy layer"]
  AUTH --> D1["D1 system of record"]
  W --> R2["R2 originals and artifacts"]
  W --> DS["DeepSeek ChatCompletions"]
  W --> WF["Cloudflare Workflows"]
  WF --> D1
  WF --> R2
  WF --> DS
  W --> RET["Retrieval adapter"]
  RET --> D1
  RET -. future .-> VEC["Vectorize"]
```

Worker 是唯一公开后端入口。D1 是业务状态与授权的事实来源；R2 保存原文件、大型提取结果和工作流产物；Workflow 执行可重试长任务；DeepSeek 只接收经过授权和预算裁剪的上下文。

## 2. 模块边界

| 模块 | 职责 | 禁止职责 |
|---|---|---|
| API route | 认证、解析 schema、调用 service、映射 HTTP | 直接拼接 prompt、散落权限 SQL、长时间解析文件 |
| Policy service | tenant/owner/project/role 判断 | 依赖前端传来的角色或 organizationId |
| Domain service | 状态转换、幂等、事务命令 | 调用未授权资源 |
| Workflow | 文件提取、finish reflection、Skill generation/validation、R2 cleanup | 创建不受 operation 约束的业务结果 |
| AI gateway | 模型路由、超时、重试、JSON 校验、usage 记录 | 决定用户权限或直接确认 Knowledge |
| Retrieval adapter | scope 过滤、召回、排名、trace | 返回未确认或无权内容 |
| Repository | 参数化 D1 查询与批次 | 在 SQL 外拼接用户字符串 |

建议代码组织为 `lib/server/{policy,services,repositories,ai,retrieval,workflows}`。Route 只依赖 service 接口，使本地测试可注入 D1/R2/AI fake。

## 3. 请求路径

### 3.1 交互消息

1. Worker 解析 session，加载 conversation 并执行 policy。
2. Retrieval adapter 使用 conversation scope 构造允许集合，再检索 Knowledge/source chunks。
3. 如果绑定 Skill Version，加载不可变 definition，并创建或复用 skill run。
4. AI gateway 构造 prompt，调用 Flash 真流式接口。
5. 每个增量流向客户端；完整内容在服务端持久化。provider attempt 无论成功失败均写入 model calls。

### 3.2 长任务

1. API 在 D1 原子创建 operation，并以 operation ID 作为 Workflow instance ID。
2. Workflow 每一步只传小型 JSON 和 R2 key；大型正文不存 step result。
3. 每一步先检查持久化 checkpoint；成功后写状态和审计。
4. 最终结果写入 D1，operation 变为 succeeded；失败写稳定错误码和可安全展示的信息。

## 4. 一致性模型

- D1 内关联业务状态使用 `DB.batch()` 原子提交。
- D1 与 R2 无分布式事务。采用先写带 operation 前缀的临时对象、D1 提交引用、再标记正式对象的顺序；失败对象进入 cleanup operation。
- Workflow 可能至少一次执行，所以所有 step 和外部调用必须以 operation/checkpoint/provider attempt ID 去重。
- 对话消息流允许客户端断开；服务端继续完成持久化，客户端通过 conversation GET 恢复。

## 5. 容量与限制

- 单文件 20 MiB、每任务 5 个文件；解析前验证实际 MIME 和扩展名。
- 单 chunk 目标 800–1,200 tokens，重叠 100 tokens；表格按 sheet/行组，PDF 保留页码。
- 每次检索默认 Knowledge 8 条、source chunks 12 条；最终 prompt 必须在模型预算内裁剪。
- API route 不承担文件全文解析和 finish reflection。
- R2 artifact key 固定为 `{orgId}/{resourceType}/{resourceId}/{artifactId}`，原始文件名只作为 metadata。

## 6. 环境与模型

生产必须绑定 `DB`、`FILES`、`INGEST_WORKFLOW`、`FINISH_WORKFLOW`、`SKILL_WORKFLOW`。Secret 包含 `DEEPSEEK_API_KEY`、Google OAuth 凭据、session signing secret。模型通过 `DEEPSEEK_FAST_MODEL=deepseek-v4-flash` 和 `DEEPSEEK_REASONING_MODEL=deepseek-v4-pro` 配置，不在业务代码重复硬编码。

## 7. 当前到目标的变化

- 将同步 source/finish route 移至 Workflows。
- 将 route 内权限判断统一迁到 policy service。
- 将全文拼接替换为 retrieval adapter。
- 将 `skill_id` 标签替换为 `skill_version_id + skill_run` 执行。
- 将分步 review 写入替换为验证完成后的单次 D1 batch。
- 保持现有页面导航、Task/Review/Skill Hub 心智模型不变。

## 8. 架构验收

实现必须证明 API route 在无 AI、无 R2 或 Workflow 重放条件下仍能返回稳定错误并恢复；任一模块测试均可注入 fake；所有跨边界调用具有 request/operation/correlation ID。

