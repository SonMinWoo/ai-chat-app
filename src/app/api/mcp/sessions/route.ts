import { isSameOrigin, mcpError } from "@/lib/mcp/http";
import { McpSessionError, openSession } from "@/lib/mcp/sessions";
import { requireEmailUser } from "@/lib/supabase/require-user";
import { normalizeDraft, validateServerInput } from "@/lib/inspector/config-file";
import type { ServerDraft } from "@/lib/inspector/types";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return mcpError("이 요청은 허용되지 않습니다.", 403);
  if (!(await requireEmailUser())) return mcpError("로그인이 필요합니다.", 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return mcpError("요청 형식이 올바르지 않습니다.", 400);
  }

  const draft = readDraft(body);
  if (!draft) return mcpError("서버 설정이 올바르지 않습니다.", 400);

  const normalized = normalizeDraft(draft);
  const invalid = validateServerInput(normalized, []);
  if (invalid) return mcpError(invalid, 400);

  try {
    const session = await openSession(normalized);
    return Response.json(session, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[mcp/sessions] connect failed");
    const message =
      error instanceof McpSessionError ? error.message : "MCP 서버에 연결하지 못했습니다.";
    return mcpError(message, 502);
  }
}

function readDraft(value: unknown): ServerDraft | null {
  if (!isRecord(value)) return null;
  if (value.transport !== "stdio" && value.transport !== "streamable-http") return null;
  if (
    typeof value.name !== "string" ||
    typeof value.command !== "string" ||
    typeof value.args !== "string" ||
    typeof value.env !== "string" ||
    typeof value.url !== "string" ||
    typeof value.headers !== "string"
  ) {
    return null;
  }
  return {
    name: value.name,
    transport: value.transport,
    command: value.command,
    args: value.args,
    env: value.env,
    url: value.url,
    headers: value.headers,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
