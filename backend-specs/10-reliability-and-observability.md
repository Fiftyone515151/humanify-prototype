# 10 — 可靠性与可观测性

## 1. 服务目标

v1 月度目标：非 AI 读取 API 99.9% 可用；写 API 99.5%；交互首个流式 token p95 ≤5 秒（不含 provider 大规模事故）；operation 99% 在规定总时限内 terminal；已确认业务结果丢失为 0；跨租户泄露为 0。

## 2. REL 控制

- **REL-001 幂等**：所有可能重试的写动作持久化 idempotency key、请求 hash 和响应；相同 key/相同 hash 返回旧结果，不同 hash 冲突。
- **REL-002 条件状态转换**：更新包含 expected status/revision；零行更新视为竞争冲突。
- **REL-003 原子 D1 batch**：Review、finish claim、Workflow terminal commit 和 supersede 使用单 batch。
- **REL-004 Workflow checkpoint**：每 step 输出 hash/key/count；重放先查 checkpoint。
- **REL-005 D1/R2 补偿**：无跨存储事务；孤儿对象、悬空引用和 deleting 状态由 cleanup/reconciliation 修复。
- **REL-006 Provider attempt**：每次请求先记 started，超时/失败也结算 usage；只重试安全错误。
- **REL-007 Backpressure**：每 conversation 只允许一个生成和一个 finish；组织/user 并发限制保护 Worker、D1 和 provider。
- **REL-008 可恢复客户端**：所有长任务可通过 operation 查询；流断开通过 conversation 恢复。
- **REL-009 稳定错误**：前端基于 code/retryable，不解析 message；内部错误不泄露细节。
- **REL-010 一致性巡检**：定时检查卡住 operation、FTS 偏差、R2 孤儿、model call started、usage 不变量和无证据 Knowledge。

## 3. 结构化日志

每条日志 JSON 字段：`timestamp,level,event,requestId,correlationId,operationId,workflowInstanceId,organizationIdHash,userIdHash,resourceType,resourceId,status,durationMs,errorCode`。ID hash 使用环境特定 salt；调试关联用 request/correlation ID。禁止 content、prompt、response、quote、email、filename、cookie、Authorization 和 R2 signed URL。

日志事件至少包括：API started/completed、policy denied、Workflow step started/completed/retried、provider attempt、D1/R2 error、operation terminal、security event。相同错误在循环中采样，终态不采样。

## 4. 指标与告警

| 指标 | 维度 | 告警 |
|---|---|---|
| `http_requests_total/latency` | route,status | 5xx >2% 持续 5 分钟 |
| `policy_denied_total` | route,reason | 跨 tenant reason 任意异常上升 |
| `operations_total/duration` | type,status | failed >5% 或超时 p99 |
| `workflow_step_retries` | workflow,step | 单 step >10% |
| `provider_calls/latency` | model,purpose,status | timeout >5% |
| `usage_unavailable_ratio` | model | >1% |
| `retrieval_empty_ratio` | scope | 基线翻倍持续 1 小时 |
| `evidence_validation_failures` | type | >2% |
| `r2_orphan_count` | age bucket | >0 且超过 24 小时 |
| `fts_drift_count` | entity | >0 |

安全/数据丢失告警立即通知；可用性告警 15 分钟内响应；成本/质量告警下个工作日处理。

## 5. 故障矩阵

| 故障 | 用户结果 | 系统处理 |
|---|---|---|
| DeepSeek 429/5xx | operation 保持 running 或交互返回 retryable | 有界退避；记每 attempt；可配置 fallback |
| DeepSeek invalid JSON | 暂不生成 draft | 一次 repair；失败 operation failed/conversation active |
| R2 put 成功、D1 失败 | 上传显示处理中后失败 | 临时 key 进入 cleanup；重试不重复 object |
| D1 成功、Workflow 未启动 | operation queued | scheduled reconciler 重新启动同 instance ID |
| Workflow step 重放 | 无重复可见结果 | checkpoint + unique constraints |
| 客户端流断开 | UI 可恢复 | 服务端继续；GET conversation 读取最终消息 |
| Review batch 失败 | 什么都不保存 | draft 保持 pending，幂等重试 |
| FTS 不可用/漂移 | 降级为有限 exact query或空上下文 | 不用全库全文拼接；触发 rebuild |
| R2 文件删除失败 | UI 立即不可见 | deleting/cleanup 重试，审计保留 |

## 6. Reconciliation

每 10 分钟：重新启动 queued 超过 2 分钟且无 Workflow 的 operation；标记 started model call 超过目的 timeout；检测 finishing conversation 无 active operation。每日：FTS 主表 hash/行数、R2 临时对象、usage 算术、confirmed Knowledge evidence、Skill organization visibility validation。修复动作均以 system actor 和独立 operation 记录。

## 7. Feature flags 与降级

服务端 flags：`AI_CHAT_ENABLED`、`FINISH_ENABLED`、`SKILL_GENERATION_ENABLED`、`ORG_PUBLISH_ENABLED`、`RAG_MODE=d1|vectorize|disabled`。关闭 RAG 时只能不用 Knowledge/Source 继续明确标注受限回复，禁止回退到全库拼接；关闭 finish 不影响读取已存在 review。

## 8. 备份、恢复与灾难演练

D1 使用 Cloudflare 时间点恢复能力和发布前备份；R2 versioning/保留按环境配置。每季度演练：恢复 D1 到隔离环境、校验 R2 引用、运行不变量、抽样完成 golden path。RPO 目标 24 小时、RTO 4 小时；对已确认资产优先恢复。

## 9. 发布门禁

任何 schema/API/Workflow 变更需通过 migration dry-run、合同测试、重放/故障注入、权限矩阵和 golden path。若出现跨租户失败、原子 Review 失败、usage 不变量失败、Skill 未加载 version 或 confirmed Knowledge 无证据，禁止发布。

