import type { ServerCatalog, ServerDraft } from "@/lib/inspector/types";

export class McpApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "McpApiError";
    this.status = status;
  }
}

export type McpInvokeBody =
  | { kind: "tool"; name: string; arguments: Record<string, unknown> }
  | { kind: "resource"; uri: string }
  | { kind: "prompt"; name: string; arguments: Record<string, string> };

export async function openMcpSession(
  draft: ServerDraft,
): Promise<{ sessionId: string; catalog: ServerCatalog }> {
  const response = await fetch("/api/mcp/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(draft),
  });
  if (!response.ok) await throwResponse(response);
  const body: unknown = await response.json();
  if (!isSessionPayload(body)) {
    throw new McpApiError("서버 응답을 해석하지 못했습니다.", response.status);
  }
  return body;
}

export async function closeMcpSession(sessionId: string, keepalive = false): Promise<void> {
  await fetch(`/api/mcp/sessions/${sessionId}`, { method: "DELETE", keepalive });
}

export async function invokeMcp(sessionId: string, input: McpInvokeBody): Promise<unknown> {
  const response = await fetch(`/api/mcp/sessions/${sessionId}/invoke`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) await throwResponse(response);
  const body: unknown = await response.json();
  if (!isRecord(body) || !("result" in body)) {
    throw new McpApiError("서버 응답을 해석하지 못했습니다.", response.status);
  }
  return body.result;
}

async function throwResponse(response: Response): Promise<never> {
  let message = "요청을 처리하지 못했습니다.";
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.message === "string" && body.message.trim()) {
      message = body.message;
    }
  } catch {
    // The status text is enough when the body is empty.
  }
  throw new McpApiError(message, response.status);
}

function isSessionPayload(value: unknown): value is { sessionId: string; catalog: ServerCatalog } {
  if (!isRecord(value) || typeof value.sessionId !== "string" || !isRecord(value.catalog)) {
    return false;
  }
  return (
    Array.isArray(value.catalog.tools) &&
    Array.isArray(value.catalog.resources) &&
    Array.isArray(value.catalog.prompts)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
