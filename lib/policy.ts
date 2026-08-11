export type ConversationAccessRow = { owner_id: unknown; scope: unknown; is_member?: unknown };

export function canReadConversation(row: ConversationAccessRow | null, user: { id: string; role: "employee" | "admin" }) {
  return Boolean(row) && (
    user.role === "admin"
    || row!.owner_id === user.id
    || (row!.scope === "client" && Boolean(row!.is_member))
  );
}

export function canWriteConversation(row: ConversationAccessRow | null, user: { id: string }) {
  return Boolean(row) && row!.owner_id === user.id;
}
