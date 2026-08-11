import { assertConversationAccess, requireUser } from "../../../../../../lib/auth";
import { runtimeEnv } from "../../../../../../lib/runtime";

/** Serve a stored HTML deck to any user authorized to read the conversation.
 *  A restrictive CSP is defence-in-depth in case escaping ever regresses. */
export async function GET(request: Request, context: { params: Promise<{ id: string; deckId: string }> }) {
  try {
    const user = await requireUser();
    const { id, deckId } = await context.params;
    if (!/^deck_[a-z0-9-]+$/i.test(deckId)) return Response.json({ error: "Presentation not found." }, { status: 404 });
    const conversation = await assertConversationAccess(id, user);
    const { FILES } = runtimeEnv();
    const object = await FILES.get(`${conversation.organization_id}/${id}/decks/${deckId}.html`);
    if (!object) return Response.json({ error: "Presentation not found." }, { status: 404 });

    const download = new URL(request.url).searchParams.get("download");
    return new Response(object.body, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": download ? 'attachment; filename="humanify-presentation.html"' : "inline",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
