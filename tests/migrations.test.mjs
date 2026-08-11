import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

test("all numbered migrations build a healthy fresh Humanify database", async () => {
  const migrationDir = new URL("../drizzle/", import.meta.url);
  const files = (await readdir(migrationDir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && /^\d{4}_.+\.sql$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual(files.map((name) => name.slice(0, 4)), files.map((_, index) => String(index).padStart(4, "0")));

  const db = new DatabaseSync(":memory:");
  for (const file of files) {
    const sql = await readFile(new URL(file, migrationDir), "utf8");
    for (const statement of sql.split("--> statement-breakpoint").map((value) => value.trim()).filter(Boolean)) {
      db.exec(statement);
    }
  }

  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
  assert.equal(tables.length, 22);
  for (const table of ["idempotency_records", "rate_limits", "skill_validation_runs", "sessions", "skill_drafts"]) {
    assert.ok(tables.some((row) => row.name === table), `missing ${table}`);
  }
  const conversationColumns = db.prepare("PRAGMA table_info(conversations)").all().map((row) => row.name);
  for (const column of ["skill_version_id", "skill_run_id", "active_finish_operation_id"]) {
    assert.ok(conversationColumns.includes(column), `missing conversations.${column}`);
  }
  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all().map((row) => row.name);
  for (const trigger of ["skill_validation_distinct_check", "model_calls_category_insert_check", "idempotency_status_check"]) {
    assert.ok(triggers.includes(trigger), `missing trigger ${trigger}`);
  }
});
