# 09 — 安全与数据治理

## 1. 威胁模型

主要风险：跨组织/跨项目 IDOR、普通员工读取其他员工 internal task、伪造 Skill/evidence/supersede、prompt injection、上传恶意文件、密钥泄露、日志正文泄露、管理员滥用、R2 孤儿对象和删除不完整。所有控制在服务端执行，前端隐藏按钮不构成权限。

## 2. 权限矩阵

| 资源/动作 | Owner Employee | Project member | Other Employee | Admin |
|---|---:|---:|---:|---:|
| internal conversation 读写 | 是 | 不适用 | 否 | 只读/治理；写入需显式 impersonation 禁止，不能替用户发消息 |
| client conversation 读取 | 是 | 是 | 否 | 是 |
| client conversation 发消息/finish/review | owner | 否，除非未来显式协作 | 否 | 否，治理不替代 owner |
| personal Skill | owner | 否 | 否 | 治理读取/撤回 |
| organization Skill | 是 | 是 | 是 | 是/发布/撤回 |
| company Knowledge | 是 | 是 | 是 | 是 |
| account/project Knowledge | 所属项目 | 所属项目 | 否 | 是 |
| usage 正文 | 自己 | 自己 | 自己 | 仅聚合和 metadata |

Admin 读取非本人 conversation/Skill/Knowledge detail 必须填写 `reason`，写 `admin.resource_accessed` 审计。Admin 不获得代表用户确认 Knowledge 或完成 review 的能力。

## 3. SEC 控制

- **SEC-001 认证**：生产仅接受签名、HttpOnly、Secure、SameSite=Lax session cookie；session token 只以 hash 存 D1，登录后轮换，登出/停用立即撤销。
- **SEC-002 OAuth**：Google callback 验证 state、nonce、PKCE、redirect allowlist、issuer/audience/expiry；只接受已邀请 email 或 bootstrap admin。
- **SEC-003 租户查询**：repository 方法参数必须包含 organizationId；通过资源 ID 查询后还要匹配 organization，未授权统一 404。
- **SEC-004 Conversation policy**：internal 仅 owner/admin；client 读取需 owner/member/admin，写操作仅 owner。
- **SEC-005 关联完整性**：client/project/Skill Version/evidence/supersedes 由服务端重新查询并验证 tenant、关系、状态和权限，不信任请求中的 scope。
- **SEC-006 CSRF/CORS**：写请求验证 Origin 等于 `APP_ORIGIN`，cookie session 配合 CSRF token；CORS 不允许通配 origin/credentials。
- **SEC-007 输入校验**：所有 JSON/multipart metadata 使用 strict Zod；字符串限制长度并拒绝 NUL；SQL 全参数化。
- **SEC-008 文件安全**：校验 magic bytes、扩展名和 MIME；禁止宏执行、外部关系抓取、公式执行和 archive；解析库运行在无网络路径，限制页/行/解压大小。
- **SEC-009 Prompt injection**：文件/用户/Knowledge 作为 untrusted data；模型不能触发权限、发布、删除或读取新资源。
- **SEC-010 Secret**：密钥只在 Worker secrets；API 仅暴露 boolean 健康状态；日志、错误、审计和模型上下文禁止 secret。
- **SEC-011 审计**：登录、邀请、成员变更、管理员读取、Review、Knowledge supersede/delete、Skill publish/unpublish/archive、预算和 retention 变更均审计。
- **SEC-012 数据删除**：先撤销访问，再异步清理 R2/FTS；删除操作和结果可审计、可重试。
- **SEC-013 限流**：按 organization+user+route；认证入口同时按 IP；限流标识不得由用户 header 伪造。
- **SEC-014 供应商最小化**：只发送任务所需内容；禁止把全组织 bootstrap、未授权 source 或用户 email 发送给 DeepSeek。

## 4. 防止已发现的越权

`GET /api/bootstrap` 的 Knowledge SQL 必须构造允许范围：`company OR client_id IN(member clients) OR project_id IN(member projects)`；不能只按 organization 查询。Conversation policy 必须把 internal owner 检查移出 client-only 条件。Conversation creation 必须验证 admin 选择的 client/project 也属于同组织，且 project.client_id 匹配。

Skill Version 查询必须联结 Skill 并检查 owner/organization visibility；用户不能通过任意 `skillVersionId` 读取个人 Skill。Evidence target 和 supersedes target 必须和 candidate 同 organization/scope/client/project。

## 5. 数据分类与处理

| 类别 | 示例 | 存储/日志规则 |
|---|---|---|
| Secret | API key、OAuth token、session token | 仅 secrets/哈希；永不日志或模型发送 |
| Restricted | 客户文件、对话正文、Knowledge quote | D1/R2；授权读取；日志只写 ID/hash |
| Internal | Skill definition、项目名称、用量 | 组织授权；发布前脱敏 |
| Public | 产品静态文案 | 可缓存 |

R2 object metadata 保存 organization/resource IDs、hash、content type，不保存 session。下载通过经过 policy 的 Worker response，不公开 bucket URL。

## 6. 审计事件合同

事件含 actor、organization、action、entity、correlation ID、时间和最小 metadata。禁止正文；Review 记录 candidate IDs/decisions，发布记录 version/hash，管理员读取记录 reason。审计表不提供普通用户修改/删除接口；retention 清理由系统 actor 执行并审计。

## 7. 安全响应

发现疑似 secret 泄露：立即轮换对应 secret、撤销 sessions、暂停模型调用、保留无正文审计和 request IDs、检查 R2/D1 访问范围。发现跨租户访问：关闭相关 route feature flag，修复 policy，运行访问日志影响面查询，通知受影响组织并补充回归测试。

## 8. 安全验收

必须包含双组织 fixture、每角色/每资源/每动作的矩阵测试、顺序与随机 ID 猜测、篡改 client/project/version/evidence、CSRF、prompt injection、恶意 PDF/XLSX、日志 secret scanner 和删除恢复测试。任何跨组织正文返回属于发布阻断级失败。

