import { assertConversationAccess, requireUser } from "../../../../lib/auth";
import { runtimeEnv } from "../../../../lib/runtime";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const conversation = await assertConversationAccess(id, user);
    const { DB } = runtimeEnv();
    const [messages, sources, review] = await Promise.all([
      DB.prepare("SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at").bind(id).all(),
      DB.prepare("SELECT id, filename, content_type, bytes, status, error, created_at FROM sources WHERE conversation_id = ? AND status != 'deleted' ORDER BY created_at").bind(id).all(),
      DB.prepare("SELECT * FROM review_drafts WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1").bind(id).first<Record<string, any>>(),
    ]);
    return Response.json({
      conversation,
      messages: messages.results,
      sources: sources.results,
      review: review ? {
        id: review.id,
        skillRecommended: Boolean(review.skill_recommended),
        skillReason: review.skill_reason,
        skill: review.skill_json ? JSON.parse(review.skill_json) : null,
        memories: JSON.parse(review.memories_json || "[]"),
        status: review.status,
      } : null,
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

