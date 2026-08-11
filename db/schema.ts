import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
};

export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ...timestamps,
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id"),
  email: text("email").notNull(),
  name: text("name").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  preferredName: text("preferred_name"),
  role: text("role", { enum: ["employee", "admin"] }).notNull(),
  passwordHash: text("password_hash"),
  ...timestamps,
}, (table) => [uniqueIndex("users_email_idx").on(table.email)]);

export const invites = sqliteTable("invites", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  email: text("email").notNull(),
  role: text("role", { enum: ["employee", "admin"] }).notNull(),
  invitedBy: text("invited_by").notNull(),
  acceptedAt: text("accepted_at"),
  ...timestamps,
}, (table) => [uniqueIndex("invites_email_idx").on(table.organizationId, table.email)]);

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("sessions_token_idx").on(table.tokenHash)]);

export const clients = sqliteTable("clients", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  ...timestamps,
});

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  ...timestamps,
});

export const projectMembers = sqliteTable("project_members", {
  projectId: text("project_id").notNull(),
  userId: text("user_id").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("project_members_unique_idx").on(table.projectId, table.userId)]);

export const conversations = sqliteTable("conversations", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  ownerId: text("owner_id").notNull(),
  scope: text("scope", { enum: ["internal", "client"] }).notNull(),
  clientId: text("client_id"),
  projectId: text("project_id"),
  skillId: text("skill_id"),
  skillVersionId: text("skill_version_id"),
  skillRunId: text("skill_run_id"),
  activeFinishOperationId: text("active_finish_operation_id"),
  title: text("title").notNull(),
  status: text("status", { enum: ["active", "finishing", "review_pending", "completed"] }).notNull(),
  ...timestamps,
}, (table) => [index("conversations_owner_idx").on(table.ownerId, table.updatedAt)]);

export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  role: text("role", { enum: ["user", "assistant", "system"] }).notNull(),
  content: text("content").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("messages_conversation_idx").on(table.conversationId, table.createdAt)]);

export const sources = sqliteTable("sources", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  ownerId: text("owner_id").notNull(),
  filename: text("filename").notNull(),
  contentType: text("content_type").notNull(),
  bytes: integer("bytes").notNull(),
  objectKey: text("object_key").notNull(),
  extractionKey: text("extraction_key").notNull(),
  status: text("status", { enum: ["ready", "failed", "deleted"] }).notNull(),
  error: text("error"),
  createdAt: text("created_at").notNull(),
});

export const modelCalls = sqliteTable("model_calls", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  userId: text("user_id").notNull(),
  skillId: text("skill_id"),
  providerRequestId: text("provider_request_id"),
  model: text("model").notNull(),
  skillRunId: text("skill_run_id"),
  purpose: text("purpose", { enum: ["chat", "clarification", "reflection", "skill_generate", "skill_validate"] }).notNull(),
  category: text("category", { enum: ["chats", "skills"] }).notNull(),
  promptTokens: integer("prompt_tokens").notNull(),
  cacheHitTokens: integer("cache_hit_tokens").notNull(),
  cacheMissTokens: integer("cache_miss_tokens").notNull(),
  completionTokens: integer("completion_tokens").notNull(),
  reasoningTokens: integer("reasoning_tokens").notNull(),
  totalTokens: integer("total_tokens").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("model_calls_user_idx").on(table.userId, table.createdAt)]);

export const reviewDrafts = sqliteTable("review_drafts", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  skillJson: text("skill_json"),
  skillRecommended: integer("skill_recommended", { mode: "boolean" }).notNull(),
  skillReason: text("skill_reason").notNull(),
  memoriesJson: text("memories_json").notNull(),
  status: text("status", { enum: ["pending", "reviewing", "completed"] }).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const skills = sqliteTable("skills", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  purpose: text("purpose").notNull(),
  visibility: text("visibility", { enum: ["personal", "organization"] }).notNull(),
  status: text("status", { enum: ["active", "unpublished"] }).notNull(),
  lifecycle: text("lifecycle", { enum: ["active", "validated", "unpublished", "archived"] }).notNull().default("active"),
  createdFromConversationId: text("created_from_conversation_id"),
  ...timestamps,
});

export const skillDrafts = sqliteTable("skill_drafts", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  ownerId: text("owner_id").notNull(),
  sourceType: text("source_type", { enum: ["standalone", "conversation"] }).notNull(),
  status: text("status", { enum: ["generating", "editable", "saved", "failed"] }).notNull(),
  definitionJson: text("definition_json"),
  generationReason: text("generation_reason"),
  revision: integer("revision").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("skill_drafts_owner_idx").on(table.ownerId, table.updatedAt)]);

export const skillVersions = sqliteTable("skill_versions", {
  id: text("id").primaryKey(),
  skillId: text("skill_id").notNull(),
  version: integer("version").notNull(),
  definitionJson: text("definition_json").notNull(),
  skillMarkdown: text("skill_markdown").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("skill_versions_unique_idx").on(table.skillId, table.version)]);

export const memories = sqliteTable("memories", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  clientId: text("client_id"),
  projectId: text("project_id"),
  scope: text("scope", { enum: ["company", "account", "project"] }).notNull(),
  category: text("category").notNull(),
  statement: text("statement").notNull(),
  evidenceJson: text("evidence_json").notNull(),
  sourceDate: text("source_date"),
  confidence: integer("confidence").notNull(),
  status: text("status", { enum: ["confirmed", "rejected", "superseded"] }).notNull(),
  supersedesId: text("supersedes_id"),
  createdBy: text("created_by").notNull(),
  confirmedBy: text("confirmed_by"),
  ...timestamps,
}, (table) => [
  index("memories_scope_idx").on(table.organizationId, table.clientId, table.projectId, table.status),
  uniqueIndex("memories_supersedes_unique").on(table.supersedesId),
]);

export const idempotencyRecords = sqliteTable("idempotency_records", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  actorId: text("actor_id").notNull(),
  routeKey: text("route_key").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  requestHash: text("request_hash").notNull(),
  responseStatus: integer("response_status"),
  responseJson: text("response_json"),
  status: text("status", { enum: ["processing", "completed"] }).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  expiresAt: text("expires_at").notNull(),
}, (table) => [
  uniqueIndex("idempotency_unique").on(table.organizationId, table.actorId, table.routeKey, table.idempotencyKey),
  index("idempotency_expiry_idx").on(table.expiresAt),
]);

export const auditEvents = sqliteTable("audit_events", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  actorId: text("actor_id").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  metadataJson: text("metadata_json").notNull(),
  createdAt: text("created_at").notNull(),
});

export const skillRuns = sqliteTable("skill_runs", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  skillId: text("skill_id").notNull(),
  skillVersionId: text("skill_version_id"),
  inputFingerprint: text("input_fingerprint"),
  status: text("status", { enum: ["active", "completed", "failed"] }).notNull().default("active"),
  qualityJson: text("quality_json"),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("skill_runs_conversation_idx").on(table.conversationId)]);

export const skillValidationRuns = sqliteTable("skill_validation_runs", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  skillId: text("skill_id").notNull(),
  skillVersionId: text("skill_version_id").notNull(),
  sourceConversationId: text("source_conversation_id"),
  validationConversationId: text("validation_conversation_id").notNull(),
  inputFingerprint: text("input_fingerprint").notNull(),
  status: text("status", { enum: ["passed", "failed"] }).notNull(),
  checksJson: text("checks_json").notNull(),
  score: integer("score"),
  reviewedBy: text("reviewed_by").notNull(),
  createdAt: text("created_at").notNull(),
  completedAt: text("completed_at"),
}, (table) => [index("skill_validation_version_idx").on(table.skillVersionId, table.status, table.createdAt)]);

export const finishOperations = sqliteTable("finish_operations", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  status: text("status", { enum: ["running", "succeeded", "failed"] }).notNull(),
  error: text("error"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  organizationId: text("organization_id").notNull(),
  userId: text("user_id").notNull(),
  route: text("route").notNull(),
  windowStartedAt: integer("window_started_at").notNull(),
  count: integer("count").notNull(),
  updatedAt: text("updated_at").notNull(),
});
