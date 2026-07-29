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
  organizationId: text("organization_id").notNull(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  role: text("role", { enum: ["employee", "admin"] }).notNull(),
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
  purpose: text("purpose", { enum: ["chat", "reflection"] }).notNull(),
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
  status: text("status", { enum: ["pending", "completed"] }).notNull(),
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
  createdFromConversationId: text("created_from_conversation_id"),
  ...timestamps,
});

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
}, (table) => [index("memories_scope_idx").on(table.organizationId, table.clientId, table.projectId, table.status)]);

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
