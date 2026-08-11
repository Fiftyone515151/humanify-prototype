# 04 — 状态机与 Workflows

## 1. 状态转换原则

所有状态改变通过 domain service 执行带前置状态的条件更新；受影响行数不是 1 即返回冲突。Workflow 重放不得跳过权限快照校验，也不得产生第二份业务结果。

## 2. 状态机

### Conversation

```mermaid
stateDiagram-v2
  [*] --> active
  active --> finishing: finish accepted
  finishing --> review_pending: review draft committed
  finishing --> active: retryable failure exhausted
  finishing --> failed: non-retryable failure
  review_pending --> completed: review atomically confirmed
  review_pending --> finishing: explicit regenerate
  active --> deleted: delete
  review_pending --> deleted: delete
  completed --> deleted: delete
```

只有 `active` 接受消息和文件；`finishing`/`review_pending` 只读；`completed` 可读取和作为 Skill 验证来源。Regenerate 必须创建新 operation、新 draft revision，并使旧 pending draft expired。

### Source

`uploaded → processing → ready`；处理错误为 `failed`；删除为任意非 deleted 状态 `→ deleting → deleted`。failed 可用新 operation 重试，但复用同一 source ID、object hash 和业务结果。

### Operation

`queued → running → succeeded|failed|cancelled`；需要外部用户事件时可 `running → waiting → running`。只有 queued/running/waiting 可取消。terminal 状态不可改变；重试通过 Workflow 内 attempt/checkpoint，不把 failed 改回 running。

### Skill draft 与 Skill

- Draft：`generating → editable → saved`；也可到 `failed` 或用户 `rejected`。
- Skill lifecycle：`active → validated → unpublished|archived`；组织发布只改变 visibility，不创建新 definition。
- 编辑已保存 Skill 创建新不可变 version，并将 lifecycle 降为 active，直到新 version 重新通过验证。

### Knowledge

Candidate：`pending → approved|rejected`。Knowledge：`confirmed → superseded|deleted`。任何反向转换都禁止；错误批准通过创建替代项纠正，不重写历史。

## 3. WF-001 Source Ingest

触发：API-005 写临时 R2 object、source(uploaded) 和 operation(queued) 后，以 operation ID 创建 instance。

| Step | 行为 | 进度 | 重试 |
|---|---|---:|---|
| `claim` | CAS operation queued→running；source→processing | 5 | 不重试冲突 |
| `inspect` | magic bytes/MIME、恶意压缩、页/行上限检查 | 15 | 1 |
| `extract` | PDF/DOCX/XLSX/CSV/TXT/MD 提取，生成带 locator 的规范文本 | 45 | 2 |
| `chunk` | 800–1,200 token 切片、hash、token count | 65 | 2 |
| `persist-artifact` | extraction JSON 写 R2 正式 key | 75 | 3，指数退避 |
| `index` | D1 batch 写 chunks 与 FTS | 90 | 3 |
| `complete` | source ready、operation succeeded、审计 | 100 | 3 |

临时 object key 已存在且 SHA-256 相同视为成功。extract 产物超过 1 MiB 只写 R2，checkpoint 仅保存 key/hash/count。失败保留原文件，source 标为 failed；可安全错误包括不支持格式、加密文件、损坏文件、超过解析上限。

## 4. WF-002 Finish Task

触发：API-006 在一个 batch 中把 conversation active→finishing、创建 operation 并设置 `active_finish_operation_id`。

1. `snapshot`：读取消息 IDs、ready source IDs、固定 Skill Version、scope 和授权 Knowledge IDs；写 hash checkpoint。
2. `retrieve`：按 [RAG 规格](./06-knowledge-extraction-and-rag.md) 取得与任务相关上下文，写 retrieval trace。
3. `reflect`：使用 reasoning model 生成严格 ReflectionSchema；模型调用最多 2 个 attempt。
4. `verify-evidence`：解析每个 locator，校验 quote、租户、conversation/source 和 scope；删除无证据 candidate，而不是降低规则。
5. `sanitize-skill`：PII/客户名检查、通用化、SkillSchema 验证并渲染预览。
6. `commit-review`：一个 D1 batch 使旧 pending draft expired，写新 review、Skill draft、Knowledge candidates/evidence，conversation→review_pending，operation→succeeded。

同一 snapshot hash 的重放复用已经完成的 model result；如果消息或 source 在 snapshot 后变化，旧 operation 失败为 `INPUT_CHANGED`，conversation 回 active，由用户重新 Finish。

## 5. WF-003 Standalone Skill Generation

触发 API-010。复用 WF-001 处理文件；所有 source ready 后：

1. 从用户描述和授权文件构建 method-only context。
2. Pro 生成 SkillSchema；禁止从文件抽取客户事实成为固定步骤参数。
3. 执行 schema、敏感实体、空步骤、不可测试质量规则检查。
4. 保存 editable draft、Markdown 和 generation reason；operation succeeded。

文件失败时 operation failed，不用缺失文件静默生成。无文件时直接生成。用户编辑只改变 draft revision，不重新调用模型。

## 6. WF-004 Skill Validation

触发 API-016。检查 validation conversation 确实绑定目标 version，且输入 fingerprint 与来源不同。

1. `collect`：读取 Skill run、输出、用户反馈和 quality checks。
2. `deterministic-checks`：结构、必需章节、引用、长度等可计算规则。
3. `judge`：Pro 对非确定性质量规则评分，只能依据输出和规则，不接触隐藏客户资料。
4. `decision`：所有 required check 通过且总分 ≥80 为 passed；任一安全/事实边界检查失败即 failed。
5. `commit`：写 validation result；若是最新 version 的首个 passed run，将 Skill lifecycle→validated。

模型评分不能覆盖确定性失败。再次验证创建新 validation run，不重写旧结果。

## 7. WF-005 R2 Cleanup

删除业务资源先在 D1 标记 deleting/deleted 并创建 cleanup operation。Workflow 逐一删除已记录 object key，`not found` 视为成功，最后清除允许硬删除的关联行。每日 scheduled job 扫描 24 小时前无 D1 引用的临时 object 和卡住超过 1 小时的 cleanup operation。

## 8. 重试、超时与取消

- DeepSeek 单 attempt 交互超时 90 秒，reflection/generation/validation 180 秒；仅网络错误、429、5xx 可重试。
- R2/D1 暂时错误最多 3 次，退避 2s/10s/30s 并加抖动；schema、权限、文件格式错误不重试。
- Workflow 总时限：source 15 分钟，finish 20 分钟，Skill generation 20 分钟，validation 15 分钟。
- cancel 只在 step 边界生效；已产生 provider usage 仍记录。Finish cancel 后 conversation 回 active；source cancel 后 source failed/error_code=`CANCELLED`。

## 9. 验收

必须以同一 instance 重放每个 Workflow，证明只有一个 review/Skill/Knowledge 结果；在每个 step 后注入失败，证明状态可恢复且 operation 进度/错误准确；重复 Finish 不产生并行 reflection。

