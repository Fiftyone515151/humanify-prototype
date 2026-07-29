import { env } from "cloudflare:workers";

export type HumanifyEnv = {
  DB: D1Database;
  FILES: R2Bucket;
  DEEPSEEK_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  BOOTSTRAP_ADMIN_EMAIL?: string;
  APP_ORIGIN?: string;
};

export function runtimeEnv(): HumanifyEnv {
  return env as unknown as HumanifyEnv;
}

export function nowIso() {
  return new Date().toISOString();
}

export function id(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

export async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, "0")).join("");
}

export async function audit(
  db: D1Database,
  organizationId: string,
  actorId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
) {
  await db.prepare(
    `INSERT INTO audit_events
      (id, organization_id, actor_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id("audit"),
    organizationId,
    actorId,
    action,
    entityType,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  ).run();
}

export async function ensureDevelopmentSeed(db: D1Database) {
  const organizationId = "org_humanify";
  const timestamp = nowIso();
  await db.prepare(
    `INSERT OR IGNORE INTO organizations (id, name, created_at, updated_at)
     VALUES (?, ?, ?, ?)`,
  ).bind(organizationId, "Humanify Pilot", timestamp, timestamp).run();

  await db.prepare(
    `INSERT OR IGNORE INTO users
      (id, organization_id, email, name, role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind("user_demo_admin", organizationId, "yi@humanify.local", "Yi Wu", "admin", timestamp, timestamp).run();

  await db.prepare(
    `INSERT OR IGNORE INTO clients
      (id, organization_id, name, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(
    "client_northstar",
    organizationId,
    "Northstar Capital",
    "Synthetic client account for the Humanify pilot.",
    timestamp,
    timestamp,
  ).run();

  await db.prepare(
    `INSERT OR IGNORE INTO projects
      (id, client_id, name, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(
    "project_northstar_advisory",
    "client_northstar",
    "Northstar Advisory",
    "Synthetic client project used by the general workflow demo.",
    timestamp,
    timestamp,
  ).run();

  await db.prepare(
    `INSERT OR IGNORE INTO project_members (project_id, user_id, created_at)
     VALUES (?, ?, ?)`,
  ).bind("project_northstar_advisory", "user_demo_admin", timestamp).run();

  return organizationId;
}

export async function ensureSyntheticDemo(db: D1Database, organizationId: string, userId: string) {
  const timestamp = nowIso();
  const clientId = `${organizationId}_northstar`;
  const projectId = `${organizationId}_northstar_advisory`;
  await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO clients
       (id, organization_id, name, description, created_at, updated_at)
       VALUES (?, ?, 'Northstar Capital', 'Synthetic client account for the Humanify demo.', ?, ?)`,
    ).bind(clientId, organizationId, timestamp, timestamp),
    db.prepare(
      `INSERT OR IGNORE INTO projects
       (id, client_id, name, description, created_at, updated_at)
       VALUES (?, ?, 'Northstar Advisory', 'Synthetic project for end-to-end acceptance.', ?, ?)`,
    ).bind(projectId, clientId, timestamp, timestamp),
    db.prepare(
      `INSERT OR IGNORE INTO project_members (project_id, user_id, created_at) VALUES (?, ?, ?)`,
    ).bind(projectId, userId, timestamp),
  ]);
}
