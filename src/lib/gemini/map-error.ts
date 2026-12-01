import { ApiError } from "@google/genai";
import {
  chatError,
  ChatRequestError,
  errorFromHttpStatus,
} from "@/lib/chat/errors";
import type { ChatError } from "@/lib/chat/types";

export function mapGeminiError(error: unknown): ChatError {
  if (error instanceof ChatRequestError) return chatError(error.code);
  if (isInvalidApiKey(error)) return chatError("AUTH");

  const status = statusOf(error);
  if (status !== undefined) return errorFromHttpStatus(status);
  return chatError("UPSTREAM");
}

function isInvalidApiKey(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.message.includes("API_KEY_INVALID") ||
      error.message.includes("API key not valid"))
  );
}

function statusOf(error: unknown): number | undefined {
  if (error instanceof ApiError) return error.status;

  if (typeof error === "object" && error !== null && "status" in error) {
    const status = error.status;
    if (typeof status === "number") return status;
  }

  return undefined;
}
