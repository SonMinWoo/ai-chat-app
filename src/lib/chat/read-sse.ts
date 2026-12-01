import type { StreamEvent } from "@/lib/chat/types";
import { isStreamEvent } from "@/lib/chat/types";

export async function readSse(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: StreamEvent) => void,
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";

      for (const frame of frames) {
        const event = parseFrame(frame);
        if (event) onEvent(event);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function parseFrame(frame: string): StreamEvent | null {
  const data = frame
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n");

  if (!data) return null;

  try {
    const parsed: unknown = JSON.parse(data);
    if (isStreamEvent(parsed)) return parsed;
  } catch {
    return { type: "error", code: "UPSTREAM" };
  }

  return { type: "error", code: "UPSTREAM" };
}
