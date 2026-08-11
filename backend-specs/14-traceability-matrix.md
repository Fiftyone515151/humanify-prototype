# 14 — 追踪矩阵

## 1. 产品需求追踪

| Requirement | 主要 API | 数据/工作流 | 控制 | 验收测试 |
|---|---|---|---|---|
| REQ-001 身份与租户隔离 | API-001–032 | users/sessions/所有 organization_id | SEC-001–005 | TEST-001–004 |
| REQ-002 创建任务 | API-003 | conversations/projects/project_members | SEC-003–005 | TEST-003/004/006 |
| REQ-003 异步文件处理 | API-005/007 | sources/source_chunks/FTS；WF-001 | SEC-008；REL-004/005 | TEST-007/008/028 |
| REQ-004 澄清 | API-004 | messages/model_calls | SEC-007/009 | TEST-009/012 |
| REQ-005 流式对话 | API-004/002 | messages/model_calls/skill_runs | REL-006/008 | TEST-010/026 |
| REQ-006 异步结束任务 | API-006/007 | operations/review_drafts；WF-002 | REL-001–004 | TEST-011/012/027 |
| REQ-007 对话提取 Skill | API-006/008 | skill_drafts；WF-002 | SEC-009/014 | TEST-020/030 |
| REQ-008 提取 Knowledge | API-006/008 | candidates/evidence；WF-002 | SEC-005 | TEST-013/016 |
| REQ-009 原子确认 | API-008 | review/skills/knowledge/audit D1 batch | REL-001–003 | TEST-014/015 |
| REQ-010 独立生成 Skill | API-010–013 | skill_drafts/sources；WF-003 | SEC-007–009 | TEST-019/020 |
| REQ-011 固定版本执行 | API-003/004/014 | skill_versions/skill_runs | SEC-005 | TEST-005/006/021 |
| REQ-012 跨输入验证 | API-016/007 | validation_runs；WF-004 | REL-001/004 | TEST-022/030 |
| REQ-013 组织发布 | API-017/018 | skills/validation/audit | SEC-003/011 | TEST-023 |
| REQ-014 授权 RAG | API-004/009 | knowledge/source FTS/retrieval_traces | SEC-003–005/014 | TEST-016–018 |
| REQ-015 Token 与成本 | API-019 | model_calls | REL-006/010 | TEST-024–026 |
| REQ-016 Operation 恢复 | API-002/007/024 | operations/checkpoints；WF-001–005 | REL-001/004/008/010 | TEST-027/028 |
| REQ-017 审计 | API-008/017/018/020 | audit_events | SEC-011 | TEST-029 |
| REQ-018 删除与保留 | API-025–028 | tombstones/R2；WF-005 | SEC-012；REL-005/010 | TEST-028/031 |
| REQ-019 用量与管理视图 | API-001/019/029–031 | model_calls/users/skills | SEC-003/011 | TEST-025/029/032 |
| REQ-020 输出边界 | API-004/015 | messages/skill_versions | SEC-007 | TEST-005/032 |

## 2. 不变量追踪

| Invariant | 强制位置 | 测试 |
|---|---|---|
| INV-001 跨组织不可见 | organization-aware repositories + policy + 404 mapping | TEST-002/006/013 |
| INV-002 Conversation 权限 | ConversationPolicy；API-002–008 | TEST-003/004 |
| INV-003 Skill Version 不可变 | 仅 INSERT repository、unique version/hash | TEST-021 |
| INV-004 仅 confirmed Knowledge 检索 | RetrievalAdapter status filter | TEST-016/018 |
| INV-005 Total=Chats+Skills | model call category CHECK + usage aggregator | TEST-024/025 |
| INV-006 Evidence 可解析 | WF-002 verifier + API-008 revalidation + FK | TEST-013/014 |
| INV-007 Operation 幂等 | operations unique key/checkpoint/instance ID | TEST-008/011/027 |
| INV-008 发布前验证 | PublishService + validation query + audit | TEST-022/023 |
| INV-009 Scope 组合合法 | D1 CHECK + Knowledge/Conversation service | TEST-004/015/016 |
| INV-010 Secret 不外泄 | config boundary + logger redaction + response schema | TEST-029 |

## 3. 安全控制到测试

| Controls | Tests |
|---|---|
| SEC-001/002 | TEST-001 |
| SEC-003/004/005 | TEST-002–006、013、015、016 |
| SEC-006/007 | API contract 全量负例、TEST-029 |
| SEC-008 | TEST-007/008 |
| SEC-009/014 | TEST-012/016/020 |
| SEC-010/011 | TEST-029 |
| SEC-012 | TEST-028/031 |
| SEC-013 | message/upload/finish rate-limit contract tests |

## 4. 可靠性控制到测试

| Controls | Tests |
|---|---|
| REL-001/002 | TEST-009/011/014/019/027 |
| REL-003 | TEST-014/015 |
| REL-004 | TEST-008/011/027 |
| REL-005 | TEST-018/028/031 |
| REL-006 | TEST-010/012/024/026 |
| REL-007 | TEST-011 及容量并发测试 |
| REL-008/009 | TEST-010/027/032 |
| REL-010 | TEST-018/025/028 |

## 5. Golden path 证据

| 阶段 | 必须存在的持久化证据 |
|---|---|
| 首次任务 | conversation、messages、ready sources/chunks、retrieval traces、chat model calls |
| Finish | finish operation/checkpoints、review draft、Skill draft、Knowledge candidates/evidence |
| 用户确认 | completed review/conversation、Skill version、confirmed Knowledge、audit events |
| 第二输入复用 | conversation.skill_version_id、skill run、不同 input fingerprint、Skill-category model calls |
| 验证 | validation operation/run、deterministic + judge checks、score/passed |
| 发布 | organization visibility、validated lifecycle、admin publish audit |
| 用量 | 每个 provider attempt、价格快照、Chats/Skills/Total 聚合 |

## 6. 完成定义

后端实现完成的必要条件：本矩阵无空行；所有 API 有 schema/权限/幂等/错误合同测试；TEST-001–032 全部通过；INV-001–010 有数据库或 service 强制而非仅靠文档；staging Cloudflare runtime 完成 golden path；现有前端主流程和构建无回归。
