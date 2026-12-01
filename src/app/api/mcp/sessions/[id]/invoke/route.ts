import type { InvokeInput } from "@/lib/mcp/catalog";
import { isSameOrigin, mcpError } from "@/lib/mcp/http";
import { invokeSession, McpSessionError } from "@/lib/mcp/sessions";
import { requireEmailUser } from "@/lib/supabase/require-user";

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) return mcpError("이 요청은 허용되지 않습니다.", 403);
  if (!(await requireEmailUser())) return mcpError("로그인이 필요합니다.", 401);

  const { id } = await context.params;
  if (!SESSION_ID.test(id)) return mcpError("연결이 끊겼습니다. 다시 연결해 주세요.", 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return mcpError("요청 형식이 올바르지 않습니다.", 400);
  }

  const input = readInvoke(body);
  if (!input) return mcpError("호출 형식이 올바르지 않습니다.", 400);

  try {
    const result = await invokeSession(id, input);
    return Response.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[mcp/invoke] request failed");
    if (error instanceof McpSessionError) {
      return mcpError(error.message, error.closed ? 404 : 502);
    }
    return mcpError("MCP 요청에 실패했습니다.", 502);
  }
}

function readInvoke(value: unknown): InvokeInput | null {
  if (!isRecord(value) || typeof value.kind !== "string") return null;
  if (value.kind === "resource") {
    return typeof value.uri === "string" && value.uri.trim() ? { kind: "resource", uri: value.uri } : null;
  }
  if (value.kind !== "tool" && value.kind !== "prompt") return null;
  if (typeof value.name !== "string" || !value.name.trim()) return null;
  if (value.arguments === undefined) {
    return value.kind === "tool"
      ? { kind: "tool", name: value.name, arguments: {} }
      : { kind: "prompt", name: value.name, arguments: {} };
  }
  if (!isRecord(value.arguments)) return null;
  if (value.kind === "prompt") {
    const args: Record<string, string> = {};
    for (const [key, entry] of Object.entries(value.arguments)) {
      if (typeof entry !== "string" && typeof entry !== "number" && typeof entry !== "boolean") {
        return null;
      }
      args[key] = String(entry);
    }
    return { kind: "prompt", name: value.name, arguments: args };
  }
  return { kind: "tool", name: value.name, arguments: value.arguments };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
