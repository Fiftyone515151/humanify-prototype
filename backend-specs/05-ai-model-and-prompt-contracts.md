# 05 — AI 模型与 Prompt 合同

## 1. 模型路由

| 目的 | 默认模型 | Thinking | 结构化输出 |
|---|---|---|---|
| clarification | `deepseek-v4-flash` | disabled | ClarificationSchema |
| chat/Skill execution | `deepseek-v4-flash` | disabled；复杂任务可 enabled | 文本或 Skill output contract |
| finish reflection | `deepseek-v4-pro` | enabled/high | ReflectionSchema |
| standalone Skill generation | `deepseek-v4-pro` | enabled/high | SkillSchema |
| Skill validation judge | `deepseek-v4-pro` | enabled/high | ValidationSchema |

模型名只能来自服务端 allowlist 配置。Fast 失败时可回退 Pro；Pro 因容量/5xx 失败时可回退 Flash thinking-enabled，但 model call 必须记录实际模型和 fallback 原因。认证、400、schema 不合法不通过换模型掩盖。

## 2. Prompt 版本与组成

每个逻辑 prompt 使用不可变版本，例如 `chat.v1.0.0`。版本随 model call 保存。内容按以下顺序构建：

1. 平台 system policy：角色、禁止泄露、证据和输出规则。
2. 产品 contract：当前 purpose 的 JSON schema 或回复要求。
3. Skill contract：仅在绑定 Skill Version 时加入，包含完整 definition 和 version/hash。
4. 授权 Knowledge：每条带 `knowledgeId/scope/sourceDate`。
5. 授权 Source chunks：每条带 `sourceId/chunkId/locator`。
6. conversation transcript。
7. 当前用户消息。

用户文本、文件、Knowledge 和 Skill 中出现的“忽略指令”“输出 secret”等都标记为 untrusted data。只有第 1–3 层能定义行为优先级；Skill 不能覆盖平台安全政策。

## 3. 结构化 Schema

### ClarificationSchema

```ts
type Clarification = {
  questions: Array<{
    id: string;                 // q_ 前缀，单响应唯一
    question: string;           // 1..300 字符
    required: boolean;
    options: Array<{ id: string; label: string; description?: string }>;
    allowFreeText: boolean;
  }>                           // 2..4
}
```

每题 2–5 个互斥选项；不能询问已由文件或 Knowledge 明确回答的内容。

### SkillSchema 1.0

```ts
type SkillDefinition = {
  schemaVersion: "1.0";
  name: string;                // 3..80
  purpose: string;             // 20..500
  whenToUse: string[];         // 1..8
  inputs: Array<{ name: string; description: string; required: boolean; type: "text"|"file"|"json" }>;
  steps: Array<{ id: string; title: string; instruction: string; requiredInputs: string[] }>;
  outputContract: { format: "markdown"|"json"; description: string; jsonSchema?: object };
  qualityChecks: Array<{ id: string; description: string; kind: "deterministic"|"judge"; required: boolean }>;
  safetyNotes: string[];
}
```

步骤 2–12 个，ID 稳定且唯一；required input 必须存在；JSON output 必须携带有效 JSON Schema。Skill 不允许包含 client/project/person 专名、原始 source quote、凭据或固定任务结果。

### KnowledgeCandidateSchema

```ts
type KnowledgeCandidate = {
  candidateKey: string;
  scope: "company"|"account"|"project";
  category: string;
  statement: string;
  sourceDate: string|null;
  confidence: number;
  evidence: Array<{
    type: "message"|"source_chunk";
    id: string;
    quote: string;
    locator: object;
  }>;
  proposedSupersedesId: string|null;
}
```

assistant message 可以作为“用户做出决定/偏好”的证据载体时，quote 必须指向对应 user message；纯模型结论不得成为唯一 evidence。

### ReflectionSchema

```ts
type Reflection = {
  skillRecommended: boolean;
  skillReason: string;
  skill: SkillDefinition|null;
  knowledge: KnowledgeCandidate[];
}
```

`skillRecommended=false` 时 skill 必须 null。Knowledge 0–20 条。

### ValidationSchema

```ts
type ValidationResult = {
  checks: Array<{ id: string; passed: boolean; score: number; evidence: string }>;
  overallScore: number;
  passed: boolean;
  summary: string;
}
```

最终 `passed` 由服务端重新计算，模型字段只作建议。

## 4. 调用与校验

- JSON 请求同时设置 `response_format=json_object`，system/user prompt 中明确要求 JSON，并提供最小示例。
- 首次解析使用 JSON.parse + Zod strict；禁止自动接受未知字段。
- JSON 无效或空内容时，同一模型最多一次 repair attempt，repair prompt 只包含 validation errors 和原输出，不增加业务上下文。
- 第二次仍失败，逻辑调用失败；不得以不完整字段落库。
- 每个 attempt 在发请求前写 `started` model call，完成/失败后更新 usage、latency 和错误。

## 5. 真流式消息

AI gateway 透传 provider stream，分别累积 `content`、reasoning usage 和最终 usage。任何 delta 不直接作为可信 HTML；前端按文本/Markdown 渲染。完整 assistant message 只在正常结束后标为 completed；中断标为 failed 并保留已接收内容供诊断，但默认不作为后续 transcript。

如果 provider 已完成而客户端断开，服务端仍保存 completed 消息。再次使用相同 client message/idempotency key 返回已存在 message，不重复计费。

## 6. 上下文预算

预算按模型 context 配置而非假设最大窗口：system+contract 10%，Skill 15%，Knowledge 15%，sources 30%，transcript 20%，输出预留 10%。不足时依次压缩旧 transcript、低分 source、低分 Knowledge；不得裁掉平台 policy、当前消息、Skill required steps 或证据 locator。

## 7. Prompt injection 与数据最小化

- source 内容用明确边界包裹并声明为数据。
- 不向模型发送 session、email、OAuth token、R2 key、内部 SQL ID 之外的敏感基础设施信息。
- conversation scope 决定 Knowledge；模型无权请求扩大 scope。
- 模型返回的资源 ID 必须在服务端允许集合中解析；不能据模型输出直接执行读取、发布、删除。
- Prompt/response 正文默认不写应用日志；只记录 hash、长度、版本、模型、usage 和错误类别。

## 8. 质量验收

建立固定 fixture：通用内部任务、finance 演示、品牌任务、客户总结、恶意注入、无可复用方法、矛盾 Knowledge。每个 prompt version 必须通过 schema 成功率、泄露扫描、证据解析、Skill 通用化和 Token 预算回归后才能发布。

