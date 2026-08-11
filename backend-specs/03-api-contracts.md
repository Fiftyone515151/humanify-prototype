# 03 — API 合同

## 1. 通用合同

所有 `/api/*`（Google OAuth start/callback 除外）要求有效 session。请求和响应为 UTF-8 JSON，文件上传为 multipart。客户端写请求发送 `X-Request-Id`；需要幂等的请求还必须发送 `Idempotency-Key`（1–128 个可打印 ASCII 字符）。服务端响应始终返回 `X-Request-Id`。

成功 envelope 仅用于非流式接口：

```json
{"data": {}, "requestId": "req_..."}
```

错误 envelope：

```json
{
  "error": {
    "code": "PROJECT_ACCESS_DENIED",
    "message": "You cannot access this project.",
    "retryable": false,
    "details": {}
  },
  "requestId": "req_..."
}
```

固定状态映射：schema 错误 `400 VALIDATION_ERROR`；未登录 `401 AUTH_REQUIRED`；已登录无权 `404 RESOURCE_NOT_FOUND`（隐藏资源存在性）；状态冲突 `409 STATE_CONFLICT`；重复幂等键参数不同 `409 IDEMPOTENCY_CONFLICT`；大小限制 `413 PAYLOAD_TOO_LARGE`；限流 `429 RATE_LIMITED`；依赖超时 `504 PROVIDER_TIMEOUT`；未知错误 `500 INTERNAL_ERROR`。错误 `details` 不得含 prompt、密钥、文件正文或 SQL。

## 2. Bootstrap 与读取

### API-001 `GET /api/bootstrap`

返回当前用户、可访问的 clients/projects、自己的最近 conversations、可使用的 Skills、作用域过滤后的 Knowledge 摘要、自己的 usage 和 admin 可见的人员汇总。Employee 的 Knowledge 查询只能是 company，加上其 project memberships 对应的 account/project；不得返回其他客户内容。

```json
{
  "data": {
    "user": {"id":"usr_1","name":"A","email":"a@example.com","role":"employee"},
    "clients": [], "projects": [], "conversations": [], "skills": [], "knowledge": [],
    "usage": {"chats":1200,"skills":300,"total":1500,"usageSource":"provider"},
    "people": [], "liveModel": true
  },
  "requestId": "req_1"
}
```

`liveModel` 只表示密钥和 model configuration 存在，不执行探测，也不暴露值。

### API-002 `GET /api/conversations/{conversationId}`

权限遵循 INV-002。返回 conversation、messages、sources、当前 review draft、绑定的 Skill Version 摘要、skill run 和活动 operations。消息按 `(createdAt,id)` 升序；默认最多 200 条，更多通过 `before` cursor 查询。

## 3. Task 与消息

### API-003 `POST /api/conversations`

请求：

```json
{
  "scope": "client",
  "clientId": "client_1",
  "projectId": "project_1",
  "skillId": "skill_1",
  "skillVersionId": "skillver_3",
  "title": "New task"
}
```

规则：internal 时 client/project 必须缺失；client 时二者必填且关系、组织、membership 有效。无 Skill 时 `skillId` 和 `skillVersionId` 均缺失；有 Skill 时二者均必填、相互匹配、状态可用、visibility 可访问。禁止由服务端默选“最新版本”，以免预览与执行版本不同。

响应 `201`：

```json
{"data":{"conversationId":"conv_1","status":"active","skillVersionId":"skillver_3"},"requestId":"req_1"}
```

### API-004 `POST /api/conversations/{conversationId}/messages`

Headers：`Idempotency-Key` 必填；`Accept: text/event-stream`。请求：

```json
{"content":"Prepare the analysis","clientMessageId":"web_01J..."}
```

服务端先原子去重 user message，再建立 assistant message `streaming` 记录。SSE 事件：

```text
event: meta
data: {"assistantMessageId":"msg_2","kind":"text","retrievalTraceId":"ret_1"}

event: delta
data: {"text":"Partial text"}

event: usage
data: {"promptTokens":100,"completionTokens":40,"totalTokens":140,"usageSource":"provider"}

event: done
data: {"assistantMessageId":"msg_2","status":"completed"}
```

澄清响应的 `meta.kind` 为 `clarification`，随后一个 `structured` 事件包含符合 ClarificationSchema 的 JSON，再发送 usage/done。错误在流开始前使用普通 HTTP envelope；开始后发送 `event:error`，其中只有稳定 code、retryable 和安全 message。客户端断开不取消 provider call，除非用户显式调用 cancel；恢复时使用 API-002。

## 4. Source 与 Operation

### API-005 `POST /api/conversations/{conversationId}/sources`

multipart 字段名 `files`，1–5 个；`Idempotency-Key` 必填。API 只验证权限、数量、大小、扩展名/MIME 并将原文件写入临时 R2 key，然后创建每文件一个 source 和 source_ingest operation。

响应 `202`：

```json
{
  "data": {
    "sources": [
      {"sourceId":"src_1","filename":"input.pdf","status":"uploaded","operationId":"op_1"}
    ]
  },
  "requestId":"req_1"
}
```

同一请求部分文件验证失败时整个请求不创建业务记录；Workflow 中某文件失败不影响其他文件，各自通过 operation 暴露状态。

### API-006 `POST /api/conversations/{conversationId}/finish`

无 body，`Idempotency-Key` 必填。仅 active conversation 可首次调用；同一 key 返回现有 operation；已有 running finish 且新 key 不同返回 `409 FINISH_ALREADY_RUNNING`。

响应 `202`：

```json
{"data":{"operationId":"op_finish_1","conversationStatus":"finishing"},"requestId":"req_1"}
```

### API-007 `GET /api/operations/{operationId}`

仅 operation actor、资源授权用户或本组织 admin 可读。

```json
{
  "data": {
    "operationId":"op_1","type":"finish_task","status":"running",
    "stage":"extracting_candidates","progress":70,
    "resource":{"type":"conversation","id":"conv_1"},
    "result":null,"error":null,"updatedAt":"2026-08-03T12:00:00Z"
  },
  "requestId":"req_1"
}
```

失败时 `error` 仅含 `{code,message,retryable}`。succeeded 的 finish result 为 `{reviewDraftId}`；source result 为 `{sourceId,chunkCount,evidenceSummary}`；Skill generation 为 `{skillDraftId}`；validation 为 `{validationRunId,status,score}`。

## 5. Review 与 Knowledge

### API-008 `POST /api/conversations/{conversationId}/review`

`Idempotency-Key` 必填；请求必须携带 draft revision，防止覆盖新候选。

```json
{
  "draftId":"review_1",
  "revision":1,
  "skill":{"decision":"approve","draftId":"sdraft_1","revision":2},
  "knowledge":[
    {
      "candidateId":"kc_1","decision":"approve",
      "value":{"category":"pricing","statement":"Approved statement","sourceDate":"2026-07-01","confidence":92,"supersedesId":null}
    },
    {"candidateId":"kc_2","decision":"reject"}
  ]
}
```

客户端可以编辑 category/statement/date/confidence，但不能提交新的 evidence locator、scope、clientId 或 projectId；这些字段来自服务端 candidate。服务端重新解析全部 evidence、验证 supersede scope，随后用一个 D1 batch 完成 Skill 保存、Knowledge 新增/替代、candidate 状态、review 状态、conversation 状态、审计和幂等结果。

响应 `200`：

```json
{"data":{"conversationStatus":"completed","skillId":"skill_1","knowledgeIds":["know_1"]},"requestId":"req_1"}
```

### API-009 `GET /api/knowledge?scope=company|account|project&clientId=&projectId=&cursor=`

返回当前用户授权的 confirmed Knowledge 摘要和证据预览。Employee 不可通过省略过滤器扩大访问范围。每页 50 条。

## 6. 独立 Skill 草稿

### API-010 `POST /api/skill-drafts`

请求 `multipart/form-data`：`prompt` 必填（10–10,000 字符），`files` 可选且遵循文件限制，`Idempotency-Key` 必填。创建 standalone draft、sources 和 skill_generate operation。

响应 `202`：

```json
{"data":{"skillDraftId":"sdraft_1","operationId":"op_1","status":"generating"},"requestId":"req_1"}
```

### API-011 `GET /api/skill-drafts/{draftId}`

仅 owner/admin 可读；返回状态、definition、rendered Markdown、sources、generation reason、revision 和 operation。生成失败时 definition 为 null。

### API-012 `PATCH /api/skill-drafts/{draftId}`

请求包含 `revision` 和完整 definition。仅 `editable` 草稿可改；服务器使用 SkillSchema 校验、脱敏扫描、重新渲染 Markdown，并以 compare-and-swap 增加 revision。revision 不匹配返回 `409 REVISION_CONFLICT`。

```json
{"revision":2,"definition":{"schemaVersion":"1.0","name":"...","purpose":"...","inputs":[],"steps":[],"outputContract":{},"qualityChecks":[]}}
```

### API-013 `POST /api/skill-drafts/{draftId}/save`

`Idempotency-Key` 必填。仅 owner 可将 editable draft 保存为 personal active Skill version 1。对话 review 中的 draft 只能通过 API-008 保存，避免绕过 Knowledge 原子确认。

## 7. Skill 详情、执行和发布

### API-014 `GET /api/skills/{skillId}`

默认返回 JSON detail：metadata、最新 version、可访问 versions、validation 摘要、发布资格。只有 owner、admin 或 organization visibility 用户可读。

### API-015 `GET /api/skills/{skillId}/export?version={n}`

返回 `text/markdown; charset=utf-8` 和安全文件名。version 缺失时导出 latest；导出内容必须来自持久化的不可变 `skill_markdown`，不能临时由当前代码重新解释。

为兼容当前前端，旧 `GET /api/skills/{skillId}` 在请求 `Accept: text/markdown` 时等价于 API-015；JSON 为新默认。

### API-016 `POST /api/skills/{skillId}/validate`

请求：

```json
{"skillVersionId":"skillver_1","validationConversationId":"conv_2"}
```

`Idempotency-Key` 必填。conversation 必须绑定同一 version、由当前用户可访问、不是 Skill 来源 conversation，且 input fingerprint 不同。返回 `202 {operationId,validationRunId}`。

### API-017 `POST /api/skills/{skillId}/publish`

仅 admin；Skill 必须 `validated` 且最新 version 有 passed validation。请求 body `{ "skillVersionId":"skillver_1" }`。成功将 visibility 设为 organization 并写审计。未验证返回 `409 SKILL_NOT_VALIDATED`。

### API-018 `POST /api/skills/{skillId}/unpublish`

owner 或 admin 可撤回；visibility 变 personal，已创建 conversation 仍使用固定版本，新的非 owner conversation 不再能选择它。

## 8. Usage 与管理

### API-019 `GET /api/usage?from={date}&to={date}&groupBy=day|model|purpose`

普通用户仅自己的 usage；admin 可增加 `userId` 或省略以看组织汇总。响应必须分别返回 chats、skills、total、provider/estimated/unavailable tokens 和 microUSD cost。total 由服务端相加验证，不读取独立可漂移列。

### API-020 `GET /api/admin/users`

仅 admin。返回本组织 active/suspended 用户的 `{id,name,email,role,status,projectIds}`，cursor 分页每页 100 条；不返回 session、conversation 或 Knowledge 正文。用于项目成员管理，不能用 bootstrap 的 usage join 代替身份列表。

## 9. 速率限制与缓存

- message：每用户 20 次/分钟、每 conversation 同时 1 个 active generation。
- finish/Skill generation/validation：每用户各 5 次/10 分钟。
- upload：每用户 100 MiB/小时。
- GET 可使用私有 `ETag`，不得使用共享公共缓存；session/auth 响应 `Cache-Control: private, no-store`。
- 429 响应包含 `Retry-After` 秒数。

## 10. 认证、取消与删除

### API-021 `GET /api/auth/google/start`

可选 query `returnTo` 只能是同源相对路径，默认 `/`。服务端生成 state、nonce、PKCE verifier，写入 10 分钟有效的 HttpOnly 临时 cookie，并 302 到 Google。不得接受请求传入的 redirect URI。

### API-022 `GET /api/auth/google/callback`

验证 OAuth state/nonce/PKCE、issuer/audience/expiry 和 invite/bootstrap policy。成功轮换 session cookie，将 invite 原子标记 accepted，并 302 到已验证 returnTo；失败清除临时 cookie并跳转 `/?authError={stableCode}`。URL 和日志不得包含 token。

### API-023 `POST /api/auth/logout`

验证 CSRF，撤销当前 session，清除 cookie。重复调用仍返回 `204`。

### API-024 `POST /api/operations/{operationId}/cancel`

仅 actor/资源 owner 可取消 queued/running/waiting operation；admin 只能治理自己发起的 operation。`Idempotency-Key` 必填。返回 `202 {operationId,status:"cancelled"}`；terminal operation 返回其现状，不反向改变。

### API-025 `DELETE /api/conversations/{conversationId}`

仅 owner；`Idempotency-Key` 必填。立即将 conversation 标记 deleted、撤销读取/发送能力，并创建 r2_cleanup operation；返回 `202 {operationId}`。Admin 需要删除时使用单独治理流程和 reason，不调用 owner endpoint。

### API-026 `DELETE /api/conversations/{conversationId}/sources/{sourceId}`

仅 active conversation owner；立即使 source 不再参与 RAG，状态 deleting，返回 cleanup operation。Source 被 confirmed Knowledge 引用时仍可删除，但相关 Knowledge 同 batch 移出 confirmed 检索并进入治理记录。

### API-027 `DELETE /api/skills/{skillId}`

Owner 可归档 personal Skill；admin 可归档 organization Skill并必须提交 `{reason}`。返回 `200 {skillId,lifecycleStatus:"archived"}`。历史 version/run 保留，Skill 不再可用于新 conversation。

### API-028 `DELETE /api/knowledge/{knowledgeId}`

仅 admin，body `{reason}`、`Idempotency-Key` 必填。Knowledge 变 deleted、FTS 同批移除、写审计；返回 `200 {knowledgeId,status:"deleted"}`。普通用户通过创建有证据的新 candidate 纠正事实，不能直接删除组织 Knowledge。

## 11. Admin 资源管理

### API-029 `POST /api/admin/clients`

仅 admin，创建 client、首个 project 和成员，`Idempotency-Key` 必填：

```json
{"clientName":"Acme","clientDescription":"","projectName":"Launch","projectDescription":"","memberIds":["usr_2"]}
```

名称 1–120 字符；member 必须是本组织 active user；admin 创建者默认加入首个 project。一个 D1 batch 创建全部记录，响应 `201 {clientId,projectId}`。

### API-030 `POST /api/admin/invites`

仅 admin，请求 `{email,role}`；email 规范化，role 为 employee/admin，`Idempotency-Key` 必填。相同 organization/email 的 pending invite 更新角色、轮换 token 和 expiry；active 用户返回 `409 USER_ALREADY_EXISTS`。响应 `201`，只返回 invite metadata，不返回 token。

### API-031 `PUT /api/admin/projects/{projectId}/members`

仅 admin，请求 `{memberIds:[...]}` 表示完整目标成员集；ID 均须是本组织 active users。一个 D1 batch 计算增删，不能移除最后一个 admin member；返回最终 member 摘要并写审计。被移除用户立即失去该项目及 account/project Knowledge 访问，但其历史 owner conversation 只读导出由 admin 治理，不能继续生成。

### API-032 `GET /api/health`

公开、限流，只返回 [部署规格](./12-deployment-and-runbook.md) 定义的非敏感版本与 binding 布尔状态；正常 200，degraded 503。

## 12. API 验收

每个 API 必须有成功、schema 失败、未登录、无权、状态冲突、重复幂等、依赖失败测试。OpenAPI 3.1 文件应从相同 Zod schema 生成或由合同测试保证一致；前端不能依赖未记录字段。
