# 02 — 数据模型与 D1 Schema

## 1. 约定

D1 是唯一业务事实来源。所有表使用 `TEXT` ID 和 UTC RFC 3339 时间；布尔值使用带 `CHECK` 的 `INTEGER`；JSON 列在写入前通过 Zod 校验。连接必须启用外键。业务删除优先软删除；R2 清理完成后才可硬删除关联行。

迁移由 Wrangler D1 migrations 顺序执行，生产迁移不得依赖 Drizzle 自动推断。下面是目标 canonical schema；现有同名表需通过 `new table → copy/normalize → integrity check → rename` 重建以补外键和约束。

## 2. 身份与组织

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('employee','admin')),
  status TEXT NOT NULL CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, email)
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('employee','admin')),
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','revoked','expired')),
  invited_by TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX sessions_user_expiry_idx ON sessions(user_id, expires_at);
CREATE INDEX invites_org_status_idx ON invites(organization_id, status, expires_at);
```

## 3. 客户与项目授权

```sql
CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, name)
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (client_id, name)
);

CREATE TABLE project_members (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX projects_org_client_idx ON projects(organization_id, client_id, status);
CREATE INDEX project_members_user_idx ON project_members(user_id, project_id);
```

Service 层必须验证 `projects.organization_id = clients.organization_id`；D1 不支持跨表 `CHECK`，因此该条件同时由写入 service 和集成测试保证。

## 4. Task、消息与文件

```sql
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  scope TEXT NOT NULL CHECK (scope IN ('internal','client')),
  client_id TEXT REFERENCES clients(id),
  project_id TEXT REFERENCES projects(id),
  skill_version_id TEXT REFERENCES skill_versions(id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  status TEXT NOT NULL CHECK (status IN
    ('active','finishing','review_pending','completed','failed','deleted')),
  active_finish_operation_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK (
    (scope = 'internal' AND client_id IS NULL AND project_id IS NULL) OR
    (scope = 'client' AND client_id IS NOT NULL AND project_id IS NOT NULL)
  )
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  kind TEXT NOT NULL CHECK (kind IN ('text','clarification','error')),
  content TEXT NOT NULL,
  structured_json TEXT,
  status TEXT NOT NULL CHECK (status IN ('streaming','completed','failed')),
  client_message_id TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (conversation_id, client_message_id)
);

CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
  skill_draft_id TEXT REFERENCES skill_drafts(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 20971520),
  sha256 TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  extraction_key TEXT,
  status TEXT NOT NULL CHECK (status IN
    ('uploaded','processing','ready','failed','deleting','deleted')),
  error_code TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((conversation_id IS NOT NULL) != (skill_draft_id IS NOT NULL))
);

CREATE TABLE source_chunks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
  text TEXT NOT NULL,
  token_count INTEGER NOT NULL CHECK (token_count > 0),
  locator_json TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (source_id, ordinal)
);

CREATE VIRTUAL TABLE source_chunks_fts USING fts5(
  chunk_id UNINDEXED,
  text,
  tokenize='unicode61 remove_diacritics 2'
);

CREATE INDEX conversations_owner_idx ON conversations(owner_id, updated_at DESC);
CREATE INDEX conversations_project_idx ON conversations(project_id, updated_at DESC);
CREATE INDEX messages_conversation_idx ON messages(conversation_id, created_at);
CREATE INDEX sources_conversation_idx ON sources(conversation_id, status);
CREATE INDEX source_chunks_source_idx ON source_chunks(source_id, ordinal);
```

`source_chunks_fts` 与 `source_chunks` 在同一 D1 batch 中增删。FTS 只做候选召回，授权查询必须先获得允许的 source IDs，再用它们限制结果。

## 5. Operation 与幂等

```sql
CREATE TABLE operations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN
    ('source_ingest','finish_task','skill_generate','skill_validate','r2_cleanup')),
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  workflow_instance_id TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN
    ('queued','running','waiting','succeeded','failed','cancelled')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  stage TEXT NOT NULL,
  result_json TEXT,
  error_code TEXT,
  error_message TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (organization_id, type, resource_id, idempotency_key)
);

CREATE TABLE operation_checkpoints (
  operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
  step_key TEXT NOT NULL,
  output_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (operation_id, step_key)
);

CREATE TABLE idempotency_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL REFERENCES users(id),
  route_key TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER,
  response_json TEXT,
  resource_type TEXT,
  resource_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('processing','completed','failed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  UNIQUE (organization_id, actor_id, route_key, idempotency_key)
);

CREATE INDEX operations_actor_idx ON operations(actor_id, created_at DESC);
CREATE INDEX operations_resource_idx ON operations(resource_type, resource_id, created_at DESC);
CREATE INDEX idempotency_expiry_idx ON idempotency_records(expires_at);
```

## 6. Skill

```sql
CREATE TABLE skill_drafts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  source_type TEXT NOT NULL CHECK (source_type IN ('conversation','standalone')),
  source_conversation_id TEXT REFERENCES conversations(id),
  status TEXT NOT NULL CHECK (status IN ('generating','editable','saved','rejected','failed')),
  definition_json TEXT,
  generation_reason TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (source_type = 'conversation' AND source_conversation_id IS NOT NULL) OR
    (source_type = 'standalone' AND source_conversation_id IS NULL)
  )
);

CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  purpose TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('personal','organization')),
  lifecycle_status TEXT NOT NULL CHECK (lifecycle_status IN
    ('active','validated','unpublished','archived')),
  latest_version INTEGER NOT NULL CHECK (latest_version >= 1),
  created_from_draft_id TEXT REFERENCES skill_drafts(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE skill_versions (
  id TEXT PRIMARY KEY,
  skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version >= 1),
  schema_version TEXT NOT NULL,
  definition_json TEXT NOT NULL,
  skill_markdown TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (skill_id, version),
  UNIQUE (skill_id, content_hash)
);

CREATE TABLE skill_runs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES skills(id),
  skill_version_id TEXT NOT NULL REFERENCES skill_versions(id),
  conversation_id TEXT NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
  input_fingerprint TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','completed','failed')),
  quality_result_json TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE skill_validation_runs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  skill_version_id TEXT NOT NULL REFERENCES skill_versions(id),
  source_conversation_id TEXT NOT NULL REFERENCES conversations(id),
  validation_conversation_id TEXT NOT NULL REFERENCES conversations(id),
  operation_id TEXT NOT NULL UNIQUE REFERENCES operations(id),
  input_fingerprint TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','running','passed','failed')),
  checks_json TEXT,
  score INTEGER CHECK (score BETWEEN 0 AND 100),
  reviewed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  completed_at TEXT,
  CHECK (source_conversation_id <> validation_conversation_id)
);

CREATE INDEX skills_org_visibility_idx ON skills(organization_id, visibility, lifecycle_status);
CREATE INDEX skill_runs_skill_idx ON skill_runs(skill_version_id, created_at DESC);
CREATE INDEX skill_validation_idx ON skill_validation_runs(skill_version_id, status, created_at DESC);
```

## 7. Knowledge 与 Review

```sql
CREATE TABLE review_drafts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
  skill_draft_id TEXT REFERENCES skill_drafts(id),
  status TEXT NOT NULL CHECK (status IN ('pending','completed','expired')),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE knowledge_candidates (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  review_draft_id TEXT NOT NULL REFERENCES review_drafts(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('company','account','project')),
  client_id TEXT REFERENCES clients(id),
  project_id TEXT REFERENCES projects(id),
  category TEXT NOT NULL,
  statement TEXT NOT NULL,
  normalized_statement TEXT NOT NULL,
  source_date TEXT,
  confidence INTEGER NOT NULL CHECK (confidence BETWEEN 0 AND 100),
  proposed_supersedes_id TEXT REFERENCES knowledge_items(id),
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE knowledge_items (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id TEXT REFERENCES clients(id),
  project_id TEXT REFERENCES projects(id),
  scope TEXT NOT NULL CHECK (scope IN ('company','account','project')),
  category TEXT NOT NULL,
  statement TEXT NOT NULL,
  normalized_statement TEXT NOT NULL,
  source_date TEXT,
  confidence INTEGER NOT NULL CHECK (confidence BETWEEN 0 AND 100),
  status TEXT NOT NULL CHECK (status IN ('confirmed','superseded','deleted')),
  supersedes_id TEXT REFERENCES knowledge_items(id),
  created_from_candidate_id TEXT UNIQUE REFERENCES knowledge_candidates(id),
  created_by TEXT NOT NULL REFERENCES users(id),
  confirmed_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK (
    (scope='company' AND client_id IS NULL AND project_id IS NULL) OR
    (scope='account' AND client_id IS NOT NULL AND project_id IS NULL) OR
    (scope='project' AND client_id IS NOT NULL AND project_id IS NOT NULL)
  )
);

CREATE TABLE evidence_links (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  candidate_id TEXT REFERENCES knowledge_candidates(id) ON DELETE CASCADE,
  knowledge_id TEXT REFERENCES knowledge_items(id) ON DELETE CASCADE,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('message','source_chunk')),
  message_id TEXT REFERENCES messages(id),
  source_chunk_id TEXT REFERENCES source_chunks(id),
  quote TEXT NOT NULL,
  locator_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK ((candidate_id IS NOT NULL) != (knowledge_id IS NOT NULL)),
  CHECK (
    (evidence_type='message' AND message_id IS NOT NULL AND source_chunk_id IS NULL) OR
    (evidence_type='source_chunk' AND source_chunk_id IS NOT NULL AND message_id IS NULL)
  )
);

CREATE VIRTUAL TABLE knowledge_fts USING fts5(
  knowledge_id UNINDEXED,
  statement,
  category,
  tokenize='unicode61 remove_diacritics 2'
);

CREATE INDEX knowledge_scope_idx ON knowledge_items(organization_id, scope, client_id, project_id, status);
CREATE INDEX candidates_review_idx ON knowledge_candidates(review_draft_id, status);
CREATE INDEX evidence_candidate_idx ON evidence_links(candidate_id);
CREATE INDEX evidence_knowledge_idx ON evidence_links(knowledge_id);
```

批准 candidate 时复制其 evidence links 到新 Knowledge；若 supersede，旧项更新和新项插入必须在同一 batch。Service 必须验证 proposed target 的 organization、scope、client/project 完全一致。

## 8. AI 调用、检索与审计

```sql
CREATE TABLE model_calls (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  conversation_id TEXT REFERENCES conversations(id),
  skill_run_id TEXT REFERENCES skill_runs(id),
  operation_id TEXT REFERENCES operations(id),
  logical_call_id TEXT NOT NULL,
  attempt INTEGER NOT NULL CHECK (attempt >= 1),
  provider TEXT NOT NULL,
  provider_request_id TEXT,
  model TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN
    ('clarification','chat','finish_reflection','knowledge_extract','skill_generate','skill_validate')),
  category TEXT NOT NULL CHECK (category IN ('chats','skills')),
  prompt_version TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  cache_hit_tokens INTEGER NOT NULL DEFAULT 0,
  cache_miss_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  reasoning_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  usage_source TEXT NOT NULL CHECK (usage_source IN ('provider','estimated','unavailable')),
  input_price_per_million_microusd INTEGER,
  cache_input_price_per_million_microusd INTEGER,
  output_price_per_million_microusd INTEGER,
  cost_microusd INTEGER,
  status TEXT NOT NULL CHECK (status IN ('started','completed','failed','timeout','cancelled')),
  latency_ms INTEGER,
  error_code TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (logical_call_id, attempt)
);

CREATE TABLE retrieval_traces (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES messages(id),
  query_text TEXT NOT NULL,
  policy_json TEXT NOT NULL,
  results_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX model_calls_user_time_idx ON model_calls(user_id, started_at DESC);
CREATE INDEX model_calls_category_time_idx ON model_calls(organization_id, category, started_at DESC);
CREATE INDEX model_calls_logical_idx ON model_calls(logical_call_id, attempt);
CREATE INDEX retrieval_conversation_idx ON retrieval_traces(conversation_id, created_at DESC);
CREATE INDEX audit_entity_idx ON audit_events(organization_id, entity_type, entity_id, created_at DESC);
```

## 9. 迁移顺序

1. 备份生产 D1；记录迁移前行数与外键异常。
2. 新增组织/项目冗余列和 operations 等无冲突表。
3. 重建 core tables 并标准化旧状态；旧 memories 迁入 `knowledge_items`，其证据无法解析的条目保持不可检索，直到管理员重新确认。
4. 为旧 Skill 建立 version 1；将 conversation 的旧 `skill_id` 固定到该版本。
5. 从 R2 extraction 生成 chunks 和 FTS；此 backfill 可重入并记录 operation。
6. 双读校验一轮发布；切换新 schema；移除旧列前至少保留一个可回滚版本。
7. 执行 `PRAGMA foreign_key_check`、行数核对、不变量 SQL 和 golden path。

## 10. 数据保留

- Session 到期后 30 天硬删除；invite 到期/撤销后 90 天。
- model calls、retrieval traces 和 audit events 默认 365 天；审计保留期由组织配置延长，不缩短至 90 天以下。
- 用户删除 task 后立即不可见，30 天恢复窗后删除 messages/chunks/R2；审计事件保留且去除正文。
- Knowledge/Skill 删除采用 tombstone，防止历史 trace 失去引用；正文在恢复窗后清除。

## 11. Schema 验收

必须通过外键检查、所有 `CHECK` 负例、跨 scope supersede 拒绝、Skill version 不可变、operation 唯一、message client ID 去重、FTS 与主表一致性，以及迁移前后业务行数和授权结果对比。
