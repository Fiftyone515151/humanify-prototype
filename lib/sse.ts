export async function* parseJsonSse(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() || "";
    for (const event of events) yield* parseEvent(event);
    if (done) {
      if (buffer.trim()) yield* parseEvent(buffer);
      break;
    }
  }
}

function* parseEvent(event: string) {
  for (const line of event.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    yield JSON.parse(data) as Record<string, any>;
  }
}
