import { requireAdmin } from "../../../../lib/auth";
import { audit, id, nowIso, runtimeEnv } from "../../../../lib/runtime";
import { protectMutation } from "../../../../lib/security";

/** Admin entry point to append confirmed Company Knowledge (the "补充企业信息"
 *  form on the Team Dashboard). */
export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    await protectMutation(request, admin, "admin.company-knowledge", 20);
    const input = await request.json() as { text?: string; statements?: string[] };
    if (input.statements !== undefined && !Array.isArray(input.statements)) {
      return Response.json({ error: "statements must be a list." }, { status: 400 });
    }
    if (String(input.text || "").length > 20_000 || (Array.isArray(input.statements) && input.statements.length > 20)) {
      return Response.json({ error: "Company Knowledge input is too large." }, { status: 413 });
    }
    const raw = Array.isArray(input.statements) && input.statements.length ? input.statements : String(input.text || "").split("\n");
    const lines = raw.map((line) => String(line).trim().slice(0, 1_000)).filter((line) => line.length >= 3).slice(0, 20);
    if (!lines.length) return Response.json({ error: "Enter at least one line of company information." }, { status: 400 });

    const { DB } = runtimeEnv();
    const timestamp = nowIso();
    const ids: string[] = [];
    const statements = lines.map((statement) => {
      const memoryId = id("memory");
      ids.push(memoryId);
      return DB.prepare(
        `INSERT INTO memories
          (id, organization_id, client_id, project_id, scope, category, statement, evidence_json, source_date, confidence, status, supersedes_id, created_by, confirmed_by, created_at, updated_at)
         VALUES (?, ?, NULL, NULL, 'company', 'company', ?, ?, NULL, 100, 'confirmed', NULL, ?, ?, ?, ?)`,
      ).bind(memoryId, admin.organizationId, statement, JSON.stringify({ type: "message", locator: "Admin entry", quote: statement }), admin.id, admin.id, timestamp, timestamp);
    });
    await DB.batch(statements);
    await audit(DB, admin.organizationId, admin.id, "knowledge.added", "organization", admin.organizationId, { count: ids.length });
    return Response.json({ added: ids.length }, { status: 201 });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
