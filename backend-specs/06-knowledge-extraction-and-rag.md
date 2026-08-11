# 06 — Knowledge 提取与 RAG

## 1. 目标与边界

Knowledge 是“有证据、经人确认、在明确作用域内可复用的事实”，不是聊天摘要。v1 使用 D1 + FTS5 的 lightweight RAG；RetrievalAdapter 隔离召回实现，使后续 Vectorize 只替换候选召回，不改变权限、排名、trace 和 API。

## 2. 可提取与不可提取内容

可提取：组织政策、已确认偏好、客户事实、项目约束、定义、标准、明确决定及有日期的状态。不可提取：模型推测、临时寒暄、未决方案、密码/令牌、受限个人敏感数据、没有证据的结论、只对当前输出有意义的中间计算。

每条陈述必须原子化，一条只表达一个可独立更新的事实。时间敏感事实必须有 `sourceDate`；无法确定日期时允许 null，但检索排名降低。

## 3. 作用域

| Conversation | 可生成候选 | 可检索 Knowledge |
|---|---|---|
| internal | company | company |
| client + client/project | account、project | company + 对应 account + 对应 project |

Employee 还必须是 project member；admin 虽可治理，也只能在当前 conversation 显式 scope 下向模型提供 Knowledge，不能把整个组织内容注入 client task。

## 4. 两阶段提取

### 阶段 A：对话中信号

消息完成后可运行低成本 signal detector，只记录 `{messageId, signalType, score}` 供 finish 使用，不创建 Knowledge、不进入 RAG、不向前端宣称已学习。该调用归类为当前 chat。

### 阶段 B：Finish consolidation

WF-002 使用 transcript、相关 source chunks、信号及现有同 scope Knowledge 生成 candidates。服务端随后：

1. 规范化空白、大小写、日期和单位，生成 `normalizedStatement`。
2. 严格验证 scope 与 conversation 一致。
3. 解析全部 evidence ID；quote 必须是目标文本的规范化子串。
4. 对相同 scope/category 运行 exact hash + FTS 冲突检索。
5. 相同事实作为 duplicate，不创建 candidate；较新替代建议带 `proposedSupersedesId`；矛盾但无法判断新旧则标记 conflict 供用户选择。
6. 删除无证据或敏感数据 candidate，并记录 rejection reason 到 operation 内部结果。

## 5. Evidence Locator

Message evidence：

```json
{"type":"message","id":"msg_1","quote":"approved budget is $50k","locator":{"start":42,"end":65}}
```

Source evidence：

```json
{
  "type":"source_chunk","id":"chunk_1","quote":"Renewal date: 2026-10-01",
  "locator":{"sourceId":"src_1","page":4,"start":120,"end":145}
}
```

PDF locator 必须有 page；XLSX 有 sheet 及 rowStart/rowEnd；DOCX 有 paragraphStart/paragraphEnd；CSV 有 rowStart/rowEnd；TXT/MD 有 lineStart/lineEnd。所有 offset 指规范化提取文本，不指原二进制字节。

确认时再次验证 evidence 没有删除、属于同 organization，且用户仍有源资源访问权。Quote 不匹配返回 `EVIDENCE_STALE`，要求重新生成 review。

## 6. 检索流程

`retrieve(conversation, query, limits)` 固定执行：

1. **Policy filter**：计算允许的 company/client/project 和 source IDs。
2. **Query normalization**：用户当前消息 + Skill step 目标，移除指令性噪声；不把全文 transcript 当 query。
3. **Candidate recall**：Knowledge FTS top 30、source FTS top 50；SQL 必须同时限制 allowed IDs/scope。
4. **Ranking**：`0.45*BM25 + 0.20*scope + 0.15*recency + 0.10*confidence + 0.10*sourceQuality`，各分量归一为 0–1。project > account > company；无日期 recency=0.3。
5. **Diversity**：同 category Knowledge 最多 3 条、同 source 最多 5 chunks；去掉相邻高度重叠 chunks。
6. **Budget**：默认 Knowledge 8、chunks 12，在 prompt token budget 内截断。
7. **Trace**：记录 query、policy scope、候选 ID/分数、入选/排除理由和 prompt 顺序，不记录密钥。

SQLite FTS `bm25()` 越小越相关，adapter 必须转成统一 0–1 relevance，避免排序方向错误。空查询时不返回全库；只允许根据当前 Skill required inputs 生成 query，否则返回空结果。

## 7. 引用与生成

传给模型的上下文使用稳定标签 `[K:know_1]`、`[S:chunk_1]`。要求涉及外部 source/组织事实的关键断言在生成草稿中携带标签；服务端只接受本次 retrieval trace 中的 ID。前端可通过标签展示文件名、页/sheet 和 quote，但不能由标签读取无权 source。

Knowledge 不是绝对真理：模型提示必须优先考虑更新日期和冲突；存在两个未解决矛盾项时向用户澄清，不静默择一。

## 8. Vectorize 升级合同

`RetrievalAdapter.search()` 输入与输出保持：

```ts
type RetrievalQuery = { organizationId: string; allowedScopes: Scope[]; allowedSourceIds: string[]; text: string; limits: Limits };
type RetrievalHit = { id: string; kind: "knowledge"|"source"; text: string; score: number; locator: object; reason: string };
```

Vectorize 只提供 semantic candidate IDs；D1 必须重新加载、授权和过滤。迁移触发条件是：语料超过 100,000 chunks、FTS offline recall@20 低于 0.75，或 p95 检索超过 250ms 连续七天。未满足条件不引入 Vectorize。

## 9. 删除、更新与重建

删除 source 同时从 FTS 移除 chunks；引用它的 confirmed Knowledge 进入治理队列，在新证据确认前不再检索。Knowledge supersede 在同一 batch 移除旧 FTS、写新 FTS。每晚校验主表 ready/confirmed 行与 FTS 行数/hash，发现偏差启动可重入 rebuild operation。

## 10. 验收

必须证明：未确认候选永不召回；普通员工无法召回其他项目；同 query 在允许 scope 内稳定排序；过期/矛盾事实处理正确；所有返回证据可定位；删除后不可召回；切换 fake Vectorize adapter 不改变权限结果。

