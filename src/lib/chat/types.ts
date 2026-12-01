export const CHAT_ERROR_CODES = [
  "AUTH",
  "LOGIN",
  "FORBIDDEN",
  "RATE_LIMIT",
  "UPSTREAM",
  "BAD_REQUEST",
  "CONFIG",
  "NETWORK",
] as const;

export type ChatErrorCode = (typeof CHAT_ERROR_CODES)[number];

export type ChatRole = "user" | "assistant";

export type ModelPart = {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
};

export type ToolCallStatus = "running" | "done" | "error";

export type ToolCallImage = {
  src: string;
  mimeType: string;
};

export type ToolCall = {
  id: string;
  name: string;
  server: string;
  arguments: Record<string, unknown>;
  status: ToolCallStatus;
  resultText?: string;
  images?: ToolCallImage[];
};

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  segments?: ModelPart[][];
  tools?: ToolCall[];
};

export type ChatError = {
  code: ChatErrorCode;
  message: string;
};

export type IncomingMessage = {
  role: ChatRole;
  content: string;
  segments?: ModelPart[][];
};

export type StreamEvent =
  | { type: "delta"; text: string }
  | { type: "clear" }
  | { type: "context"; segments: ModelPart[][] }
  | { type: "tool"; call: ToolCall }
  | { type: "done" }
  | { type: "error"; code: ChatErrorCode };

export type ChatRoom = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
};

export const SESSION_STORAGE_KEY = "ai-chat:session";
export const ROOMS_STORAGE_KEY = "ai-chat:rooms";
export const EMPTY_ROOM_TITLE = "새 채팅";
export const MAX_API_MESSAGES = 40;
export const MAX_STORED_MESSAGES = 100;
export const MAX_MESSAGE_LENGTH = 8_000;
export const MAX_HISTORY_TEXT = 32_000;
export const MAX_ROOMS = 30;
export const ROOM_TITLE_LIMIT = 32;

export function isChatErrorCode(value: unknown): value is ChatErrorCode {
  return (
    typeof value === "string" &&
    (CHAT_ERROR_CODES as readonly string[]).includes(value)
  );
}

export function isStreamEvent(value: unknown): value is StreamEvent {
  if (typeof value !== "object" || value === null || !("type" in value)) {
    return false;
  }

  const event = value as {
    type?: unknown;
    text?: unknown;
    code?: unknown;
    segments?: unknown;
    call?: unknown;
  };
  if (event.type === "delta") return typeof event.text === "string";
  if (event.type === "clear") return true;
  if (event.type === "context") return Array.isArray(event.segments);
  if (event.type === "tool") return isToolCall(event.call);
  if (event.type === "done") return true;
  if (event.type === "error") return isChatErrorCode(event.code);
  return false;
}

function isToolCall(value: unknown): value is ToolCall {
  if (typeof value !== "object" || value === null) return false;
  const call = value as {
    id?: unknown;
    name?: unknown;
    server?: unknown;
    arguments?: unknown;
    status?: unknown;
    resultText?: unknown;
    images?: unknown;
  };
  if (typeof call.id !== "string" || typeof call.name !== "string" || typeof call.server !== "string") {
    return false;
  }
  if (call.status !== "running" && call.status !== "done" && call.status !== "error") return false;
  if (typeof call.arguments !== "object" || call.arguments === null || Array.isArray(call.arguments)) {
    return false;
  }
  if (call.resultText !== undefined && typeof call.resultText !== "string") return false;
  if (call.images === undefined) return true;
  return (
    Array.isArray(call.images) &&
    call.images.every(
      (image) =>
        typeof image === "object" &&
        image !== null &&
        "src" in image &&
        "mimeType" in image &&
        typeof image.src === "string" &&
        typeof image.mimeType === "string",
    )
  );
}
