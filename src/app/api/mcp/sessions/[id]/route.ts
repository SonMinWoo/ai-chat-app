import { isSameOrigin, mcpError } from "@/lib/mcp/http";
import { closeSession } from "@/lib/mcp/sessions";

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) return mcpError("이 요청은 허용되지 않습니다.", 403);

  const { id } = await context.params;
  if (!SESSION_ID.test(id)) return mcpError("세션을 찾을 수 없습니다.", 404);

  await closeSession(id);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
