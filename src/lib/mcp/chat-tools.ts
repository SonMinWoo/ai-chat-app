import { invokeSession, listSessionTools } from "@/lib/mcp/sessions";
import type { ConnectedSession } from "@/lib/mcp/connected-sessions";

export type ChatTool = {
  sessionId: string;
  server: string;
  name: string;
  declarationName: string;
  description: string;
  parameters: Record<string, unknown>;
};

const MAX_TOOLS = 64;

export async function loadChatTools(sessions: ConnectedSession[]): Promise<ChatTool[]> {
  const groups = await Promise.all(
    sessions.map(async (session) => {
      const tools = await listSessionTools(session.id);
      return tools.map((tool) => ({
        sessionId: session.id,
        server: session.name,
        name: tool.name,
        description: tool.description,
        parameters: parametersSchema(tool.inputSchema),
      }));
    }),
  );

  const flat = groups.flat().slice(0, MAX_TOOLS);
  const counts = new Map<string, number>();
  for (const tool of flat) counts.set(tool.name, (counts.get(tool.name) ?? 0) + 1);

  const used = new Set<string>();
  return flat.map((tool) => {
    const source = (counts.get(tool.name) ?? 0) > 1 ? `${tool.server}_${tool.name}` : tool.name;
    return { ...tool, declarationName: uniqueDeclarationName(source, used) };
  });
}

export async function callChatTool(
  tools: ChatTool[],
  declarationName: string,
  args: Record<string, unknown>,
): Promise<{ tool: ChatTool; result: unknown }> {
  const tool = tools.find((item) => item.declarationName === declarationName);
  if (!tool) {
    throw new Error("요청한 MCP 도구를 찾지 못했습니다.");
  }
  const result = await invokeSession(tool.sessionId, {
    kind: "tool",
    name: tool.name,
    arguments: args,
  });
  return { tool, result };
}

function parametersSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const properties =
    typeof schema.properties === "object" && schema.properties !== null && !Array.isArray(schema.properties)
      ? schema.properties
      : {};
  const required = Array.isArray(schema.required)
    ? schema.required.filter((item): item is string => typeof item === "string")
    : [];
  return {
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}

function uniqueDeclarationName(raw: string, used: Set<string>): string {
  let name = raw.replace(/[^a-zA-Z0-9_.:-]/g, "_");
  if (!/^[A-Za-z_]/.test(name)) name = `tool_${name}`;
  name = name.slice(0, 120) || "tool";
  let unique = name;
  let index = 2;
  while (used.has(unique)) {
    unique = `${name.slice(0, 110)}_${index}`;
    index += 1;
  }
  used.add(unique);
  return unique;
}
