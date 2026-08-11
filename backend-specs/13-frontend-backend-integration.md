# 13 — 前后端集成

## 1. 原则

保留现有 `Home → Chat → Review → Dashboard/Skill Hub` 结构、视觉和主要操作。前端不负责权限、状态推导、Token 归类、Skill 验证资格或 evidence 真伪；只展示后端合同。新增界面限制为异步进度、独立 Skill generation、完整 Skill preview 和更明确的候选冲突/证据状态。

## 2. 客户端类型来源

API Zod schema 是事实来源，并生成/导出 TypeScript types。前端不得继续用广泛的 `Record<string, any>` 作为 conversation/review/Skill 合同。核心联合类型：

```ts
type OperationStatus = "queued"|"running"|"waiting"|"succeeded"|"failed"|"cancelled";
type ConversationStatus = "active"|"finishing"|"review_pending"|"completed"|"failed"|"deleted";
type SourceStatus = "uploaded"|"processing"|"ready"|"failed"|"deleting"|"deleted";
type SkillLifecycle = "active"|"validated"|"unpublished"|"archived";
type Usage = { chats: number; skills: number; total: number; provider: number; estimated: number; unavailable: number };
```

前端 exhaustive switch 未知状态时显示可恢复错误并刷新，不能把未知值当成功。

## 3. Home 与创建 Task

- 选择 Skill 时缓存 `skillId + latest displayed skillVersionId`，创建请求同时发送二者。
- Preview 后再 Use，确保看到的 version 就是执行 version。
- 后端返回 `SKILL_VERSION_STALE` 时刷新详情并要求用户确认新版本，不能静默替换。
- client/project 下拉仍来自 bootstrap；请求失败时保留用户 prompt/files 供重试。

## 4. Chat 与文件

上传 API 返回 202 后，文件卡片按 operation 状态显示 Uploaded/Processing/Ready/Failed；只允许 ready sources 进入消息/RAG。前端以 1–2 秒指数退避轮询 API-007，页面失焦降到 5 秒，terminal 后停止。刷新时从 API-002 的 active operations 恢复。

消息改用 SSE parser，处理 `meta/delta/structured/usage/done/error`。只有 done 后把 assistant 标 completed；断线显示 “Reconnecting” 并读取 conversation，不自动重发没有明确幂等结果的消息。每次发送生成并持久保存 `clientMessageId` 和 Idempotency-Key，直到得到终态。

Finish Task 得到 operation 后页面显示进度并禁用新消息；失败且 conversation 回 active 时显示 Retry，复用同一业务意图但使用新的 idempotency key。成功自动打开 reviewDraftId。

## 5. Review

保持现有 Skill + Memory candidates 双区布局，但 UI 文案统一使用 Knowledge。每条 Knowledge 展示 scope、category、statement、confidence、source date、证据 quote 及 page/sheet/line；点击证据通过授权接口定位，不拼 R2 URL。

冲突 candidate 展示现有 Knowledge 与新陈述，让用户选择 reject、approve new 或 supersede；前端只能传 candidate ID、decision 和允许编辑字段。提交包含 draft revision，保存中禁用重复点击；409 revision conflict 刷新草稿并保留本地编辑供比较。

Review 成功后只使用响应的 skillId/knowledgeIds 更新界面，不乐观创建资产。原子失败时全部保持 pending。

## 6. 独立 Skill Generation

Skill Hub 增加 `Create Skill`：

1. 输入用途/方法描述，可选上传文件。
2. POST API-010，进入 generation progress。
3. operation succeeded 后打开 draft preview。
4. 用户编辑 name/purpose/when to use/inputs/steps/output/quality checks。
5. PATCH 使用 revision；服务端返回渲染后的 Markdown 和 sanitization findings。
6. 无 blocking finding 时 Save as personal Skill。

失败保留 prompt 和文件列表；已成功上传文件不重复上传。生成页面不承诺 Skill 已验证或已发布。

## 7. Skill Preview/Hub

现有 modal 扩展为完整 preview：metadata、version selector、definition sections、validation badge、creator/visibility、Use、Export、Validate、Publish/Unpublish。按钮规则来自后端 capabilities：

```json
{"canUse":true,"canEdit":true,"canValidate":false,"canPublish":false,"publishBlockers":["No passed validation for version 2"]}
```

前端不得自行根据 role/状态重算。Use 创建绑定所选 version 的 task；Export 指向 API-015；Publish 仅 admin 且后端再次检查。

## 8. Dashboard 与 Token

Dashboard 展示 `Total = Chats + Skills`，数据直接来自 API-019；estimated 用量带说明，unavailable 展示为调用数而非假定 tokens。日期过滤发送 timezone，图表总计必须与 header 数字一致。Admin people 列表只展示聚合，不提供 conversation 正文跳转。

## 9. 错误与可访问性

- 基于稳定 error code 映射中文/英文文案；未知错误显示 request ID。
- Retry 只用于 `retryable=true`；权限/validation 不无限重试。
- operation 使用 `aria-live=polite`，失败聚焦错误摘要；modal 有 focus trap/ESC/返回焦点。
- 流式内容尊重 reduced motion；结构化澄清可键盘选择。
- 页面刷新和浏览器后退不能重复消息、Finish、Review 或 Skill save。

## 10. 兼容迁移

第一阶段后端继续接受当前 message plain stream 和旧 Skill Markdown GET，但新前端优先 SSE/JSON。第二阶段前端全部切换后移除兼容分支。Bootstrap 字段 `memories` 可暂时与新 `knowledge` 同时返回一个版本；前端切换后删除旧字段。所有过渡字段在响应 header 标记 deprecation 日期。

## 11. 前端验收

不要求重做现有视觉。必须通过：上传/finish 刷新恢复、真正 Skill version 选择、独立 generation、完整 preview、证据定位、revision conflict、未验证发布 blocker、流断开恢复、usage 恒等式和移动/键盘基础可用性。

