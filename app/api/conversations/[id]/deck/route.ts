import { assertConversationWriteAccess, requireUser } from "../../../../../lib/auth";
import { renderDeck } from "../../../../../lib/deck";
import { deepseekDeck } from "../../../../../lib/deepseek";
import { withIdempotency } from "../../../../../lib/idempotency";
import { DECK_PREFIX, isDeliverableMessage } from "../../../../../lib/message-kinds";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";
import { protectMutation } from "../../../../../lib/security";

/** Generate an HTML slide deck from the conversation's latest deliverable and
 *  store it as an R2 artifact, then post a deck message the chat can render. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    return await withIdempotency(request, user, `deck:${id}`, async () => {
      await protectMutation(request, user, "conversations.deck", 10);
      const conversation = await assertConversationWriteAccess(id, user);
      const { DB, FILES } = runtimeEnv();

      const messages = await DB.prepare("SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at").bind(id).all();
      const deliverable = [...(messages.results as any[])]
        .filter((message) => message.role === "assistant" && isDeliverableMessage(message.content))
        .at(-1)?.content;
      if (!deliverable) return Response.json({ error: "Produce a deliverable first, then make slides from it." }, { status: 409 });

      const sourceRows = await DB.prepare("SELECT filename, extraction_key FROM sources WHERE conversation_id = ? AND status = 'ready'").bind(id).all();
      const parts: string[] = [];
      for (const source of sourceRows.results as any[]) {
        const object = await FILES.get(source.extraction_key);
        if (object) {
          const extracted = await object.json<{ text: string }>();
          parts.push(`Source ${source.filename}:\n${extracted.text.slice(0, 20_000)}`);
        }
      }

      const deck = await deepseekDeck({ user, conversation, content: String(deliverable), context: parts.join("\n\n") });
      const html = renderDeck(deck);
      const deckId = makeId("deck");
      const key = `${conversation.organization_id}/${id}/decks/${deckId}.html`;
      await FILES.put(key, html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });

      try {
        await DB.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)")
          .bind(makeId("msg"), id, `${DECK_PREFIX}${JSON.stringify({ deckId, title: deck.title, slideCount: deck.slides.length })}`, nowIso()).run();
      } catch (error) {
        await FILES.delete(key);
        throw error;
      }
      return Response.json({ deckId, title: deck.title, slideCount: deck.slides.length }, { status: 201 });
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
