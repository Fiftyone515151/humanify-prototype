# 08 — Token 用量与成本

## 1. 记账单位

一行 `model_calls` 表示一次真实 provider HTTP attempt，而不是一个用户动作。一个逻辑调用重试两次有两行，确保成本不被漏记。`logicalCallId` 连接 attempts；`conversationId`、`skillRunId`、`operationId` 提供来源追踪。

## 2. 类别归因

每个 attempt 恰好一个 category：

- `chats`：没有 Skill run 的 clarification、普通 chat、对话中 signal、finish reflection、Knowledge extraction。
- `skills`：绑定 Skill run 的 clarification/chat；standalone Skill generation；Skill validation；从 Skill task 触发的 finish reflection。

判定优先级：存在 `skillRunId` → skills；purpose 为 `skill_generate`/`skill_validate` → skills；否则 chats。不能仅检查前端传来的 skillId。数据库 CHECK 与 service 单元测试共同保证类别只有二选一。

## 3. Usage 字段

优先保存 provider 返回：prompt/input、cache hit、cache miss、completion/output、reasoning、total。若 provider 的 total 缺失，计算 `prompt + completion`；reasoning 若已包含在 completion，不再次加入 total。

`usageSource`：

- `provider`：provider response/final stream event 的实际值。
- `estimated`：开发 fake 或 provider 未返回 usage 时，通过固定 tokenizer/估算器得到。
- `unavailable`：请求可能计费但无法取得或可靠估算。

生产 Dashboard 默认展示 provider + estimated，并明确 estimated 比例；unavailable attempt 单列计数，不能当作 0 成本成功。

## 4. 失败、超时与流式

请求发出前写 started 行。获得 provider 响应后，无论业务 JSON 校验是否成功，都保存 usage；HTTP 429/5xx 若没有 usage 保存 0 + unavailable。超时后若 provider request ID 可查询则补账，否则 unavailable。客户端断开不影响最终 usage 写入。

Repair、fallback 和 retry 都是新 attempt；它们继承同一业务 category，但具有独立模型、purpose/attempt、status 和费用。

## 5. 成本计算

每次调用保存当时价格快照，单位为每百万 token 的 microUSD；调用成本同样为 microUSD：

```text
inputCost = cacheMissTokens * missPrice / 1,000,000
cacheCost = cacheHitTokens * hitPrice / 1,000,000
outputCost = completionTokens * outputPrice / 1,000,000
costMicrousd = round(inputCost + cacheCost + outputCost)
```

若 provider 只提供 prompt total 且 cache hit 是其子集，则 `cacheMiss = prompt - cacheHit`。价格来自版本化 server config，不能从当前价格反算历史成本。价格未知时 cost=null，而不是 0。

## 6. 聚合合同

任意用户/组织/日期窗口：

```text
Chats = SUM(total_tokens WHERE category='chats')
Skills = SUM(total_tokens WHERE category='skills')
Total = Chats + Skills
```

Dashboard 查询仅聚合 terminal/started 全部 attempts；started 超过超时阈值先由 reconciliation 标为 timeout。日期按 UTC 存储，API 可接受展示 timezone，但边界转换在 service 完成。

按 purpose/model/day 聚合的子项之和必须等于类别总计。Admin people 统计先分别聚合 model calls 和 Skills，再 join users，避免多表 join 造成 token 乘倍。

## 7. 预算与限制

- 用户级可配置日/月 soft budget；达到 80% 返回响应 header 和 UI warning。
- 达到 hard budget 后拒绝新的生成请求 `429 TOKEN_BUDGET_EXCEEDED`，但允许读取、导出、删除和完成已开始的 usage 写账。
- operation 开始时只做预算预检，不预扣虚构 tokens；并发上限防止同时超额。
- Admin 可调整预算，变化写审计且不重算历史。

## 8. 对账与可观测性

每日 job 检查 started 卡住、total 算术、类别空值、负数、provider request 重复和聚合不变量。若 provider 提供账单导出，可按 request ID/日/model 对账；差异 >2% 或 unavailable >1% 触发告警。

日志只含 call ID、request ID、模型、purpose、category、token/cost、latency、status；不含 prompt/response。

## 9. 当前实现迁移

旧 `model_calls` 迁入新表：已有 usage 标 `provider`，本地 fake 标 `estimated`；无法判断标 `unavailable`。旧 clarification purpose 修正为合法枚举。无法确认 Skill 真执行的旧调用保持原历史 category，但加 migration note，不能作为 validation 证据。

## 10. 验收

覆盖成功、repair、fallback、429、超时、客户端断开、fake usage、价格变化和 admin 多表聚合。使用随机数据验证 1,000 个窗口均满足 INV-005，且相同 idempotency key 不产生重复逻辑调用。

