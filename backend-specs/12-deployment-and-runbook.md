# 12 — 部署与 Runbook

## 1. 环境

固定三套环境：local、staging、production。每套使用独立 D1、R2、Workflow bindings、OAuth client 和 session secret；不得把 staging/production 数据复制到 local。部署账户、数据库和 bucket ID 通过 Wrangler 环境配置，不进入前端 bundle。

## 2. Bindings 与配置

Worker 必需 bindings：

```toml
[[d1_databases]]
binding = "DB"
database_name = "humanify-${ENV}"
database_id = "environment-specific"

[[r2_buckets]]
binding = "FILES"
bucket_name = "humanify-${ENV}-files"

[[workflows]]
binding = "INGEST_WORKFLOW"
name = "humanify-${ENV}-ingest"
class_name = "IngestWorkflow"

[[workflows]]
binding = "FINISH_WORKFLOW"
name = "humanify-${ENV}-finish"
class_name = "FinishWorkflow"

[[workflows]]
binding = "SKILL_WORKFLOW"
name = "humanify-${ENV}-skill"
class_name = "SkillWorkflow"
```

Secrets：`DEEPSEEK_API_KEY`、`GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`、`SESSION_SIGNING_SECRET`。普通 vars：`APP_ORIGIN`、`DEEPSEEK_BASE_URL=https://api.deepseek.com`、`DEEPSEEK_FAST_MODEL=deepseek-v4-flash`、`DEEPSEEK_REASONING_MODEL=deepseek-v4-pro`、prompt versions、feature flags、retention days。启动时校验配置；生产缺任一必需项应 fail closed。

## 3. Migration 流程

1. 从 main 的干净构建产物部署；保存 commit SHA、migration version、prompt versions。
2. 在 staging 新 D1 snapshot 上执行 migrations，运行 `foreign_key_check`、schema/invariant tests 和 golden path。
3. 生产发布前创建 D1 恢复点并记录 R2 lifecycle/versioning 状态。
4. 先部署向后兼容代码，再应用 additive/rebuild migration，再开启双读检查。
5. 运行 backfill operations；监控失败率和 FTS 差异。
6. 切换新读路径 feature flag；至少观察 30 分钟。
7. 最后切换异步前端行为和写路径；旧列/旧路径至少下一个稳定版本再移除。

迁移脚本不可依赖本地种子数据。每一步可重复执行或通过 migration ledger 明确阻止重复。

## 4. 发布步骤

- 执行 lint、typecheck、tests、build、Wrangler dry run。
- 确认 D1/R2/Workflow bindings 指向目标环境；打印资源名称但不打印 secret。
- 部署 Worker/Workflow classes；应用 migrations；执行只读健康检查。
- 使用隔离 smoke 用户完成登录、创建 internal task、消息、operation query 和读取；production smoke 默认不上传真实客户数据。
- 逐步开启 `AI_CHAT_ENABLED`、`FINISH_ENABLED`、`SKILL_GENERATION_ENABLED`、`ORG_PUBLISH_ENABLED`。
- 记录发布审计：commit、操作者、时间、migration、flags、smoke 结果。

## 5. 健康检查

`GET /api/health` 无需 session，只返回版本、环境和组件布尔状态，不调用付费模型：

```json
{"status":"ok","version":"git-sha","checks":{"d1":true,"r2Binding":true,"workflows":true,"liveModel":true}}
```

`status=degraded` 返回 503；不得返回 account ID、database ID、bucket、模型 key 或异常堆栈。另有 admin-only deep health 进行 D1 read、R2 临时对象 put/get/delete 和 staging model call；production 仅手工运行。

## 6. 回滚

代码回滚只能回到兼容当前 schema 的版本。若 migration 已新增写入：先关闭相关 feature flag，停止新 operations，等待/取消进行中 Workflow，再部署兼容版本。破坏性 schema 变更通过新 migration 前滚修复，不能在生产直接删除表。

若新写路径导致错误数据：冻结 Review/publish，保存审计和受影响 IDs，从恢复点复制到隔离 D1 评估，使用经过测试的修复 migration。R2 不批量删除，先生成明确 object manifest 并通过 cleanup Workflow。

## 7. 常见故障 Runbook

### Operations 长时间 queued

检查 Workflow binding/class、instance ID 和 scheduled reconciler；不要手工创建不同 instance。恢复相同 ID，确认 operation checkpoint 后观察 terminal。

### DeepSeek 高失败率

查看按 model/status 的无正文指标；若 429 降低并发并尊重 Retry-After；5xx 可启用允许的 fallback；认证错误立即关闭 AI flags 并轮换/修复 secret，不反复重试。

### D1 锁或延迟

暂停 backfill/低优先级 cleanup，检查长 batch 和并发 finish；保持 Review 原子性，不拆成非原子写。必要时限制组织并发。

### FTS 漂移

切换 `RAG_MODE=disabled` 或受限 exact 模式，禁止全文注入；启动 rebuild operation，核对主表 hash/行数后恢复 d1。

### 疑似权限泄露

立即关闭受影响 route/feature，保留审计和日志，修复 policy，运行双组织测试，识别受影响 resource/request IDs，按安全响应流程处理。

### Token 统计异常

停止成本告警自动动作但不停止原始 model call 记录；运行 logical attempt/price/聚合对账。禁止直接修改总计，修复原始行或聚合查询。

## 8. 本地开发

本地使用独立 D1/R2 emulation 和 fake AI 默认模式；真实 DeepSeek key 放忽略文件或 Wrangler secret，不写 `.env.example` 的真实值。启动后 seed 只创建通用组织/用户/客户/项目，不把 finance 写入 schema。结束验证时停止开发进程并确认端口释放。

## 9. 上线验收

生产启用全部功能前：migration 校验通过、TEST-002/014/025/030 通过、operation 与 provider 告警生效、恢复点存在、回滚版本可部署、on-call 能按本 Runbook 处理一次 staging 故障演练。

