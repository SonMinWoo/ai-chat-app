import { ChatRequestError } from "@/lib/chat/errors";
import { sanitizeSegments } from "@/lib/chat/model-parts";
import type { ConnectedSession } from "@/lib/mcp/connected-sessions";
import {
  sanitizeSavedToolArgument,
  type SavedToolArgument,
} from "@/lib/mcp/saved-tool-values";
import type { IncomingMessage } from "@/lib/chat/types";
import {
  MAX_API_MESSAGES,
  MAX_HISTORY_TEXT,
  MAX_MESSAGE_LENGTH,
} from "@/lib/chat/types";

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ChatTurnRequest = {
  messages: IncomingMessage[];
  sessions: ConnectedSession[];
  savedTools: SavedToolArgument[];
};

export function parseChatRequest(body: unknown): ChatTurnRequest {
  if (!isRecord(body) || !Array.isArray(body.messages)) {
    throw new ChatRequestError("BAD_REQUEST");
  }

  const incoming = body.messages;
  if (incoming.length === 0 || incoming.length > MAX_API_MESSAGES) {
    throw new ChatRequestError("BAD_REQUEST");
  }

  const messages = incoming.flatMap((value, index) =>
    parseMessage(value, index === incoming.length - 1),
  );
  if (messages.length === 0 || messages.at(-1)?.role !== "user") {
    throw new ChatRequestError("BAD_REQUEST");
  }

  return {
    messages,
    sessions: parseSessions(body.sessions),
    savedTools: parseSavedTools(body.savedTools),
  };
}

function parseMessage(value: unknown, isLast: boolean): IncomingMessage[] {
  if (!isRecord(value)) throw new ChatRequestError("BAD_REQUEST");

  const { role, content } = value;
  if (role !== "user" && role !== "assistant") {
    throw new ChatRequestError("BAD_REQUEST");
  }
  if (typeof content !== "string") throw new ChatRequestError("BAD_REQUEST");

  const trimmed = content.trim();
  if (isLast) {
    if (role !== "user" || !trimmed || trimmed.length > MAX_MESSAGE_LENGTH) {
      throw new ChatRequestError("BAD_REQUEST");
    }
    return [{ role, content: trimmed }];
  }

  const kept =
    trimmed.length > MAX_HISTORY_TEXT
      ? trimmed.slice(0, MAX_HISTORY_TEXT)
      : trimmed;
  const segments =
    role === "assistant" ? sanitizeSegments(value.segments) : undefined;
  if (!kept && !segments) return [];

  return [
    {
      role,
      content: kept,
      ...(segments ? { segments } : {}),
    },
  ];
}

function parseSessions(value: unknown): ConnectedSession[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 8) throw new ChatRequestError("BAD_REQUEST");

  const sessions: ConnectedSession[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string") {
      throw new ChatRequestError("BAD_REQUEST");
    }
    if (!SESSION_ID.test(item.id) || seen.has(item.id)) throw new ChatRequestError("BAD_REQUEST");
    const name = item.name.trim().slice(0, 80);
    if (!name) throw new ChatRequestError("BAD_REQUEST");
    seen.add(item.id);
    sessions.push({ id: item.id, name });
  }
  return sessions;
}

function parseSavedTools(value: unknown): SavedToolArgument[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 40) throw new ChatRequestError("BAD_REQUEST");
  return value.map((item) => {
    const field = sanitizeSavedToolArgument(item);
    if (!field) throw new ChatRequestError("BAD_REQUEST");
    return field;
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
