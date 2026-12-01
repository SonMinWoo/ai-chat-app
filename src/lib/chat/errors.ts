import type { ChatError, ChatErrorCode } from "@/lib/chat/types";
import { isChatErrorCode } from "@/lib/chat/types";

const MESSAGES: Record<ChatErrorCode, string> = {
  AUTH: "인증에 실패했습니다. API 키를 확인해 주세요.",
  LOGIN: "로그인이 필요합니다.",
  FORBIDDEN: "이 요청은 허용되지 않습니다.",
  RATE_LIMIT: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  UPSTREAM: "AI 서버에 일시적인 문제가 있습니다. 잠시 후 다시 시도해 주세요.",
  BAD_REQUEST: "메시지를 처리하지 못했습니다. 내용을 확인해 주세요.",
  CONFIG: "서버의 Gemini 설정이 완료되지 않았습니다.",
  NETWORK: "연결에 실패했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.",
};

export class ChatRequestError extends Error {
  readonly code: ChatErrorCode;

  constructor(code: ChatErrorCode) {
    super(MESSAGES[code]);
    this.name = "ChatRequestError";
    this.code = code;
  }
}

export function chatError(code: ChatErrorCode): ChatError {
  return { code, message: MESSAGES[code] };
}

export function statusForCode(code: ChatErrorCode): number {
  switch (code) {
    case "AUTH":
    case "LOGIN":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "RATE_LIMIT":
      return 429;
    case "BAD_REQUEST":
      return 400;
    case "CONFIG":
      return 500;
    default:
      return 502;
  }
}

export function errorFromHttpStatus(status: number): ChatError {
  if (status === 401) return chatError("AUTH");
  if (status === 403) return chatError("FORBIDDEN");
  if (status === 404) return chatError("CONFIG");
  if (status === 429) return chatError("RATE_LIMIT");
  if (status >= 500) return chatError("UPSTREAM");
  return chatError("BAD_REQUEST");
}

export function resolveChatError(value: unknown, status?: number): ChatError {
  if (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    isChatErrorCode(value.code)
  ) {
    return chatError(value.code);
  }

  if (typeof status === "number") return errorFromHttpStatus(status);
  return chatError("UPSTREAM");
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
