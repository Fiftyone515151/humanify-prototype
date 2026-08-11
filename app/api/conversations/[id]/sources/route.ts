import { assertConversationWriteAccess, requireUser } from "../../../../../lib/auth";
import { extractSource, validateUpload } from "../../../../../lib/files";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";
import { protectMutation } from "../../../../../lib/security";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    await protectMutation(request, user, "sources.upload", 10);
    const { id } = await context.params;
    const conversation = await assertConversationWriteAccess(id, user);
    if (conversation.status !== "active") return Response.json({ error: "Files can only be added to active tasks." }, { status: 409 });
    const form = await request.formData();
    const files = form.getAll("files").filter((item): item is File => item instanceof File);
    if (!files.length) return Response.json({ error: "Select at least one file." }, { status: 400 });

    const { DB, FILES } = runtimeEnv();
    const existing = await DB.prepare("SELECT count(*) AS count FROM sources WHERE conversation_id = ? AND status != 'deleted'").bind(id).first<{ count: number }>();
    if ((existing?.count || 0) + files.length > 5) return Response.json({ error: "A task can contain up to five files." }, { status: 400 });

    const saved = [];
    for (const file of files) {
      validateUpload(file);
      const sourceId = makeId("src");
      const objectKey = `${user.organizationId}/${id}/${sourceId}/${file.name}`;
      const extractionKey = `${user.organizationId}/${id}/${sourceId}/extraction.json`;
      try {
        const extraction = await extractSource(file);
        await Promise.all([
          FILES.put(objectKey, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } }),
          FILES.put(extractionKey, JSON.stringify(extraction), { httpMetadata: { contentType: "application/json" } }),
        ]);
        await DB.prepare(
          `INSERT INTO sources
           (id, conversation_id, owner_id, filename, content_type, bytes, object_key, extraction_key, status, error, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ready', NULL, ?)`,
        ).bind(sourceId, id, user.id, file.name, file.type || "application/octet-stream", file.size, objectKey, extractionKey, nowIso()).run();
        saved.push({ id: sourceId, filename: file.name, status: "ready", evidence: extraction.evidence });
      } catch (error) {
        await Promise.allSettled([FILES.delete(objectKey), FILES.delete(extractionKey)]);
        await DB.prepare(
          `INSERT INTO sources
           (id, conversation_id, owner_id, filename, content_type, bytes, object_key, extraction_key, status, error, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'failed', ?, ?)`,
        ).bind(sourceId, id, user.id, file.name, file.type || "application/octet-stream", file.size, objectKey, extractionKey, (error as Error).message, nowIso()).run();
        saved.push({ id: sourceId, filename: file.name, status: "failed", error: (error as Error).message });
      }
    }
    return Response.json({ sources: saved });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
