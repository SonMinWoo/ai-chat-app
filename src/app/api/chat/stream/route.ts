import { ChatRequestError, chatError, isAbortError, statusForCode } from "@/lib/chat/errors";
import { parseChatRequest } from "@/lib/chat/parse-request";
import type { ChatErrorCode, StreamEvent } from "@/lib/chat/types";
import { mapGeminiError } from "@/lib/gemini/map-error";
import { runChatTurn } from "@/lib/gemini/stream-with-tools";
import { requireEmailUser } from "@/lib/supabase/require-user";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError("FORBIDDEN");
  if (!(await requireEmailUser())) return jsonError("LOGIN");

  let turn;
  try {
    turn = parseChatRequest(await request.json());
  } catch (error) {
    if (error instanceof ChatRequestError) return jsonError(error.code);
    return jsonError("BAD_REQUEST");
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: StreamEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      try {
        await runChatTurn({
          messages: turn.messages,
          sessions: turn.sessions,
          savedTools: turn.savedTools,
          signal: request.signal,
          send,
        });
        if (!request.signal.aborted) send({ type: "done" });
        controller.close();
      } catch (error) {
        if (request.signal.aborted || isAbortError(error)) {
          controller.close();
          return;
        }

        const mapped = mapGeminiError(error);
        const message = error instanceof Error ? error.message : "";
        console.error("[chat/stream]", mapped.code, message.slice(0, 240));
        send({ type: "error", code: mapped.code });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

function jsonError(code: ChatErrorCode) {
  return Response.json(chatError(code), {
    status: statusForCode(code),
    headers: { "Cache-Control": "no-store" },
  });
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const host = request.headers.get("host");
  if (!host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
