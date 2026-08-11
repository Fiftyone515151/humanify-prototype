import { requireUser } from "../../../../lib/auth";
import { withIdempotency } from "../../../../lib/idempotency";
import { audit, id, nowIso, runtimeEnv } from "../../../../lib/runtime";
import { protectMutation } from "../../../../lib/security";

/**
 * First-run onboarding for an unbound account. Creates the user's organization
 * (company or personal), makes them its Admin, and stores the company info /
 * common tasks they typed as confirmed Company Knowledge.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    return await withIdempotency(request, user, "auth.onboarding", async () => {
    await protectMutation(request, user, "auth.onboarding", 10);
    if (user.organizationId) return Response.json({ error: "This account is already set up." }, { status: 409 });

    const input = await request.json() as { mode?: string; orgName?: string; orgInfo?: string; tasks?: string };
    const mode = input.mode === "personal" ? "personal" : "company";
    const orgName = (mode === "company" ? input.orgName?.trim() : `${user.name}'s workspace`) || "";
    if (mode === "company" && !orgName) return Response.json({ error: "Enter your company name." }, { status: 400 });
    const knowledgeText = (mode === "company" ? input.orgInfo : input.tasks)?.trim() || "";
    if (orgName.length > 120 || knowledgeText.length > 20_000) {
      return Response.json({ error: "Workspace details are too long." }, { status: 413 });
    }
    const lines = knowledgeText.split("\n").map((line) => line.trim().slice(0, 1_000)).filter((line) => line.length >= 3).slice(0, 20);

    const { DB } = runtimeEnv();
    const organizationId = id("org");
    const timestamp = nowIso();
    const claim = await DB.prepare(
      "UPDATE users SET organization_id = ?, role = 'admin', updated_at = ? WHERE id = ? AND organization_id IS NULL RETURNING id",
    ).bind(organizationId, timestamp, user.id).first<{ id: string }>();
    if (!claim) return Response.json({ error: "This account is already set up." }, { status: 409 });

    const statements = [
      DB.prepare("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)").bind(organizationId, orgName.slice(0, 120), timestamp, timestamp),
    ];
    for (const statement of lines) {
      statements.push(DB.prepare(
        `INSERT INTO memories
          (id, organization_id, client_id, project_id, scope, category, statement, evidence_json, source_date, confidence, status, supersedes_id, created_by, confirmed_by, created_at, updated_at)
         VALUES (?, ?, NULL, NULL, 'company', ?, ?, ?, NULL, 100, 'confirmed', NULL, ?, ?, ?, ?)`,
      ).bind(
        id("memory"), organizationId, mode === "personal" ? "common task" : "company",
        statement, JSON.stringify({ type: "message", locator: "Onboarding", quote: statement }),
        user.id, user.id, timestamp, timestamp,
      ));
    }
    try {
      await DB.batch(statements);
      await audit(DB, organizationId, user.id, "org.created", "organization", organizationId, { mode, knowledgeLines: lines.length });
      return Response.json({ organizationId, knowledgeCount: lines.length, status: "ready" }, { status: 201 });
    } catch (error) {
      await DB.prepare("UPDATE users SET organization_id = NULL, updated_at = ? WHERE id = ? AND organization_id = ?")
        .bind(nowIso(), user.id, organizationId).run();
      throw error;
    }
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
