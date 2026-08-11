# 11 — 测试与验收

## 1. 测试层级

- 单元：Zod、policy、状态转换、sanitizer、chunker、ranking、Token 分类/成本、Markdown renderer。
- Repository/D1：真实本地 D1 migrations、外键、batch rollback、FTS、查询授权。
- API contract：真实 route + fake session/D1/R2/Workflow/AI，验证 status/envelope/SSE/idempotency。
- Workflow：每 step 注入失败并重放相同 instance。
- E2E：浏览器通过现有 UI 完成 golden path。
- 安全与质量：双组织权限矩阵、prompt injection、证据/Skill 泄露、模型 fixture 回归。

测试不调用付费模型作为普通 CI 前提。AI gateway 使用可重放 fixture；nightly/staging 才使用小预算真实 DeepSeek smoke test，密钥不出现在快照或日志。

## 2. 固定测试数据

至少包含组织 A/B；每组织 admin、employee owner、同项目 member、非 member；两个 clients、三个 projects；internal/client conversations；personal/organization Skills；confirmed/superseded/candidate Knowledge；PDF/DOCX/XLSX/CSV/TXT/MD fixtures；恶意 prompt 和跨租户 ID。

Finance 只作为其中一个通用性 fixture，另含品牌任务和客户会议总结，防止 schema 被 finance 特化。

## 3. 必须通过的测试

| ID | 场景 | 通过条件 |
|---|---|---|
| TEST-001 | 登录/session 生命周期 | state/nonce/PKCE 有效；过期、撤销、错误 audience 拒绝 |
| TEST-002 | tenant 隔离 | 组织 A 的任何角色不能发现/读取/修改组织 B 资源 |
| TEST-003 | internal conversation | 仅 owner/admin 可读，只有 owner 可继续对话/finish/review |
| TEST-004 | client project 权限 | owner 可写、member 可读、non-member 404；client/project 不匹配拒绝 |
| TEST-005 | Skill Version 注入 | 第二任务 prompt 包含固定 version/hash/steps，且无来源客户上下文 |
| TEST-006 | 非法 Skill ID/version | 跨租户、个人、版本不匹配、archived 均拒绝 |
| TEST-007 | 文件验证 | 6 个文件、>20MiB、伪 MIME、加密/损坏文件返回稳定错误 |
| TEST-008 | source Workflow | 全格式 locator 正确；重放不重复 chunks/FTS/R2 |
| TEST-009 | clarification | 首消息 2–4 问题，schema 严格；重试不重复 user/assistant message |
| TEST-010 | 真 SSE | meta/delta/usage/done 顺序正确；断开后最终消息可恢复 |
| TEST-011 | Finish 并发 | 并发/重复请求只产生一个 active operation 和一个 review |
| TEST-012 | AI JSON repair | 空/无效/未知字段触发一次 repair，二次失败不落半成品 |
| TEST-013 | evidence 验证 | 篡改 ID/quote/locator、删除 source、跨项目证据拒绝 |
| TEST-014 | Review 原子性 | 在每条 SQL 注入失败，Skill/Knowledge/review/conversation 全部不发生部分写入 |
| TEST-015 | supersede | 仅同 tenant/scope/client/project 可替代，旧新状态同批完成 |
| TEST-016 | Knowledge 权限 | bootstrap、list、retrieval 均不泄露其他项目；candidate 永不召回 |
| TEST-017 | RAG 排名/trace | 允许集先过滤；结果、分数、排除理由和引用可解析 |
| TEST-018 | RAG 删除/重建 | source/Knowledge 删除后不可召回；FTS drift 可重建 |
| TEST-019 | 独立 Skill 生成 | 描述+文件异步生成 editable draft；失败文件不静默忽略 |
| TEST-020 | Skill 脱敏 | client/project/email/key/固定结果被阻止；通用变量保留可执行性 |
| TEST-021 | Skill 版本不可变 | edit 产生新 version；旧 hash/Markdown/历史 run 不变 |
| TEST-022 | Skill validation | 不同 conversation/fingerprint、硬检查、≥80 分才 passed |
| TEST-023 | 发布门槛 | 未验证、新 version 未验证、非 admin 发布均拒绝；撤回生效 |
| TEST-024 | Token 分类 | 普通/Skill chat、finish、generation、validation、repair/fallback 归类正确 |
| TEST-025 | Token 不变量 | 随机窗口 Total=Chats+Skills；admin join 不造成倍增 |
| TEST-026 | provider failure usage | 429、5xx、timeout、invalid JSON、断流均留下 attempt 与 usageSource |
| TEST-027 | operation 恢复 | 刷新后读取进度/结果；queued 无 Workflow 被 reconciler 恢复 |
| TEST-028 | D1/R2 补偿 | 两种单边成功均最终无可见脏状态和 24h 以上孤儿 |
| TEST-029 | audit/secret | 所有治理事件存在；日志、响应、审计通过 secret/PII scanner |
| TEST-030 | 完整 golden path | 第一次提取确认，第二输入真实复用、验证、admin 发布、usage 可追踪 |
| TEST-031 | 删除与保留 | 立即撤权、恢复窗、R2/FTS 清理、tombstone/audit 正确 |
| TEST-032 | 前端兼容 | 现有 Home/Chat/Review/Dashboard/Skill Hub 主流程不回归 |

## 4. Golden path 断言

TEST-030 必须检查数据库证据，而不只看 UI：第二 conversation 的 `skill_version_id`、唯一 skill run、model calls skill category、retrieval trace scope、quality result、passed validation、发布 audit。第二输入与来源 input fingerprint 必须不同；输出满足 Skill output contract。

## 5. 性能与容量

- API-001 p95 <500ms；API-002（不含大正文）p95 <500ms。
- 20MiB/最大页数合法 fixture 在 source Workflow 15 分钟内完成且不超过 Worker memory。
- 100,000 chunks 下 D1 FTS p95 <250ms；不满足时使用 [RAG 升级条件](./06-knowledge-extraction-and-rag.md)。
- 同组织 20 个并发 message、5 个 finish 时无 D1 lock storm、重复结果或 usage 丢失。

## 6. 模型质量门禁

每个 prompt version 在至少 30 个固定案例上：结构化成功率 ≥98%（包含一次 repair）；Knowledge evidence 可解析率 100%；高风险 Skill 实体泄露 0；应生成/不应生成 Skill 的 precision/recall 各 ≥0.85；validation judge 与人工标注一致率 ≥0.85。低于门槛不发布 prompt。

## 7. CI 与发布门禁

每次提交运行 `npm run lint`、`npx tsc --noEmit`、领域测试、D1 migration + repository/API/Workflow tests、Markdown 合同检查。合并前运行 build 和 TEST-030 fake-provider E2E。Staging 使用真实 provider smoke；生产发布后只创建隔离 smoke 数据并立即清理。

## 8. 当前基线

审计时已有 lint、TypeScript、5 个 domain tests 和 production build 通过。新实现不得删除这些测试；将其纳入 TEST-007、009、020 和 032 的回归集。通过构建不等价于 Cloudflare runtime 验收，必须在本地 Wrangler 和 staging Worker 各验证一次。

