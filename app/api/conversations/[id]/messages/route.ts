import { assertConversationAccess, requireUser } from "../../../../../lib/auth";
import { deepseekChat } from "../../../../../lib/deepseek";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const conversation = await assertConversationAccess(id, user);
    if (conversation.status !== "active") return Response.json({ error: "This task is no longer active." }, { status: 409 });
    const input = await request.json() as { content?: string };
    const content = input.content?.trim();
    if (!content) return Response.json({ error: "Message cannot be empty." }, { status: 400 });

    const { DB, FILES } = runtimeEnv();
    const timestamp = nowIso();
    await DB.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)")
      .bind(makeId("msg"), id, content, timestamp).run();

    const [messageRows, sourceRows, memoryRows] = await Promise.all([
      DB.prepare("SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at").bind(id).all(),
      DB.prepare("SELECT id, filename, extraction_key FROM sources WHERE conversation_id = ? AND status = 'ready'").bind(id).all(),
      conversation.scope === "internal"
        ? DB.prepare("SELECT id, scope, category, statement FROM memories WHERE organization_id = ? AND scope = 'company' AND status = 'confirmed' ORDER BY updated_at DESC LIMIT 50").bind(user.organizationId).all()
        : DB.prepare(
          `SELECT id, scope, category, statement FROM memories
           WHERE organization_id = ? AND status = 'confirmed'
             AND ((scope = 'account' AND client_id = ?) OR (scope = 'project' AND project_id = ?))
           ORDER BY updated_at DESC LIMIT 50`,
        ).bind(user.organizationId, conversation.client_id, conversation.project_id).all(),
    ]);

    const sourceParts: string[] = [];
    for (const source of sourceRows.results as any[]) {
      const object = await FILES.get(source.extraction_key);
      if (object) {
        const extracted = await object.json<{ text: string }>();
        sourceParts.push(`Source ${source.id} (${source.filename}):\n${extracted.text}`);
      }
    }
    const memoryContext = (memoryRows.results as any[]).map((item) => `Memory ${item.id} [${item.scope}/${item.category}]: ${item.statement}`).join("\n");
    const sourceContext = sourceParts.join("\n\n").slice(0, 800_000);
    if (sourceParts.join("\n\n").length > 800_000) {
      return Response.json({ error: "The extracted source content is too large. Remove one or more files and try again." }, { status: 413 });
    }

    const response = await deepseekChat({
      user,
      conversation,
      messages: (messageRows.results as any[]).map((message) => ({ role: message.role, content: message.content })),
      context: [memoryContext, sourceContext].filter(Boolean).join("\n\n"),
    });
    const assistantId = makeId("msg");
    await DB.batch([
      DB.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)")
        .bind(assistantId, id, response.content, nowIso()),
      DB.prepare("UPDATE conversations SET title = CASE WHEN title = 'New task' THEN ? ELSE title END, updated_at = ? WHERE id = ?")
        .bind(content.slice(0, 72), nowIso(), id),
    ]);
    const encoder = new TextEncoder();
    let offset = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (offset >= response.content.length) {
          controller.close();
          return;
        }
        const next = response.content.slice(offset, offset + 36);
        offset += 36;
        controller.enqueue(encoder.encode(next));
      },
    });
    return new Response(body, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Humanify-Message-Id": assistantId,
        "X-Humanify-Total-Tokens": String(response.usage.total_tokens || 0),
      },
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
