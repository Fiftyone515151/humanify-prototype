import { assertConversationWriteAccess, requireUser } from "../../../../../lib/auth";
import { deepseekChatStream, deepseekClarify } from "../../../../../lib/deepseek";
import { CLARIFICATION_PREFIX } from "../../../../../lib/message-kinds";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";
import { protectMutation } from "../../../../../lib/security";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    await protectMutation(request, user, "messages.create", 30);
    const { id } = await context.params;
    const conversation = await assertConversationWriteAccess(id, user);
    if (conversation.status !== "active") return Response.json({ error: "This task is no longer active." }, { status: 409 });
    const input = await request.json() as { content?: string };
    const content = input.content?.trim();
    if (!content) return Response.json({ error: "Message cannot be empty." }, { status: 400 });
    if (content.length > 20_000) return Response.json({ error: "Message is too long." }, { status: 413 });

    const { DB, FILES } = runtimeEnv();
    const timestamp = nowIso();
    const userMessageId = makeId("msg");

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
        sourceParts.push(`Source ${source.id} (${source.filename}):\n${extracted.text.slice(0, 40_000)}`);
      }
    }
    const memoryContext = (memoryRows.results as any[]).map((item) => `Memory ${item.id} [${item.scope}/${item.category}]: ${item.statement}`).join("\n");
    const fullSourceContext = sourceParts.join("\n\n");
    const sourceContext = fullSourceContext.slice(0, 120_000);
    if (fullSourceContext.length > 120_000) {
      return Response.json({ error: "The extracted source content is too large. Remove one or more files and try again." }, { status: 413 });
    }

    if (messageRows.results.length === 0) {
      const clarification = await deepseekClarify({
        user,
        conversation,
        task: content,
        context: [memoryContext, sourceContext].filter(Boolean).join("\n\n"),
      });
      const assistantId = makeId("msg");
      await DB.batch([
        DB.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)")
          .bind(userMessageId, id, content, timestamp),
        DB.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)")
          .bind(assistantId, id, `${CLARIFICATION_PREFIX}${JSON.stringify(clarification)}`, nowIso()),
        DB.prepare("UPDATE conversations SET title = CASE WHEN title = 'New task' THEN ? ELSE title END, updated_at = ? WHERE id = ?")
          .bind(content.slice(0, 72), nowIso(), id),
      ]);
      return Response.json({ kind: "clarification", clarification, messageId: assistantId });
    }

    let skill: { version: number; definition: Record<string, any> } | undefined;
    if (conversation.skill_version_id) {
      const versionRow = await DB.prepare("SELECT version, definition_json FROM skill_versions WHERE id = ?")
        .bind(conversation.skill_version_id).first<{ version: number; definition_json: string }>();
      if (versionRow) skill = { version: versionRow.version, definition: JSON.parse(versionRow.definition_json || "{}") };
    }

    const response = await deepseekChatStream({
      user,
      conversation,
      messages: [
        ...(messageRows.results as any[]).map((message) => ({
          role: message.role,
          content: String(message.content).startsWith(CLARIFICATION_PREFIX)
            ? `Clarification questions presented to the user:\n${String(message.content).slice(CLARIFICATION_PREFIX.length)}`
            : message.content,
        })),
        { role: "user", content },
      ],
      context: [memoryContext, sourceContext].filter(Boolean).join("\n\n"),
      skill,
    });
    const assistantId = makeId("msg");
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      async start(controller) {
        try {
          for await (const delta of response.chunks) controller.enqueue(encoder.encode(delta));
          const completed = await response.finalize();
          await DB.batch([
            DB.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)")
              .bind(userMessageId, id, content, timestamp),
            DB.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)")
              .bind(assistantId, id, completed.content, nowIso()),
            DB.prepare("UPDATE conversations SET title = CASE WHEN title = 'New task' THEN ? ELSE title END, updated_at = ? WHERE id = ?")
              .bind(content.slice(0, 72), nowIso(), id),
          ]);
          controller.close();
        } catch (error) {
          controller.error(error);
        }
      },
    });
    return new Response(body, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Humanify-Message-Id": assistantId,
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
