import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { invokeOnClient, loadCatalog, type InvokeInput } from "@/lib/mcp/catalog";
import type { ServerCatalog, ServerDraft } from "@/lib/inspector/types";

const MAX_SESSIONS = 8;
const IDLE_MS = 30 * 60 * 1000;
const CONNECT_TIMEOUT_MS = 60_000;
const STDERR_LIMIT = 2_000;

type McpSession = {
  id: string;
  client: Client;
  lastUsed: number;
};

type SessionStore = Map<string, McpSession>;

const globalStore = globalThis as typeof globalThis & {
  __mcpSessions?: SessionStore;
};

const sessions: SessionStore = globalStore.__mcpSessions ?? new Map();
globalStore.__mcpSessions = sessions;

export class McpSessionError extends Error {
  readonly closed: boolean;

  constructor(message: string, closed = false) {
    super(message);
    this.name = "McpSessionError";
    this.closed = closed;
  }
}

export async function openSession(
  draft: ServerDraft,
): Promise<{ sessionId: string; catalog: ServerCatalog }> {
  sweepIdle();
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = oldestSession();
    if (!oldest) break;
    await closeSession(oldest.id);
  }

  const stderr = { text: "" };
  const client = new Client({ name: "ai-chat-app", version: "0.1.0" });
  const transport = createTransport(draft, stderr);

  try {
    await client.connect(transport, { timeout: CONNECT_TIMEOUT_MS });
    const catalog = await loadCatalog(client);
    const id = crypto.randomUUID();
    sessions.set(id, { id, client, lastUsed: Date.now() });
    return { sessionId: id, catalog };
  } catch (error) {
    await client.close().catch(() => undefined);
    throw new McpSessionError(connectMessage(error, stderr.text));
  }
}

export async function closeSession(id: string): Promise<void> {
  const session = sessions.get(id);
  if (!session) return;
  sessions.delete(id);
  await session.client.close().catch(() => undefined);
}

export type SessionTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export async function listSessionTools(id: string): Promise<SessionTool[]> {
  sweepIdle();
  const session = sessions.get(id);
  if (!session) return [];
  session.lastUsed = Date.now();
  try {
    const listed = await session.client.listTools(undefined, { timeout: 20_000 });
    return listed.tools.flatMap((tool) => {
      const inputSchema = isRecord(tool.inputSchema) ? tool.inputSchema : {};
      return [
        {
          name: tool.name,
          description: tool.description ?? "",
          inputSchema,
        },
      ];
    });
  } catch {
    return [];
  }
}

export async function invokeSession(id: string, input: InvokeInput): Promise<unknown> {
  sweepIdle();
  const session = sessions.get(id);
  if (!session) {
    throw new McpSessionError("연결이 끊겼습니다. 다시 연결해 주세요.", true);
  }
  session.lastUsed = Date.now();
  try {
    return await invokeOnClient(session.client, input);
  } catch (error) {
    if (isClosed(error)) {
      await closeSession(id);
      throw new McpSessionError("연결이 끊겼습니다. 다시 연결해 주세요.", true);
    }
    const message = error instanceof Error ? error.message : "MCP 요청에 실패했습니다.";
    throw new McpSessionError(message);
  }
}

function createTransport(draft: ServerDraft, stderr: { text: string }) {
  if (draft.transport === "streamable-http") {
    const headers = parseKeyValue(draft.headers);
    return new StreamableHTTPClientTransport(new URL(draft.url), {
      requestInit: { headers },
    });
  }

  const transport = new StdioClientTransport({
    command: draft.command,
    args: draft.args
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
    env: { ...getDefaultEnvironment(), ...parseKeyValue(draft.env) },
    stderr: "pipe",
  });
  collectStderr(transport.stderr, stderr);
  return transport;
}

function collectStderr(
  stream: { on(event: "data", listener: (chunk: unknown) => void): void } | null,
  stderr: { text: string },
) {
  stream?.on("data", (chunk: unknown) => {
    const piece =
      typeof chunk === "string" ? chunk : Buffer.isBuffer(chunk) ? chunk.toString("utf8") : "";
    stderr.text = (stderr.text + piece).slice(-STDERR_LIMIT);
  });
}

function connectMessage(error: unknown, stderr: string): string {
  const message = error instanceof Error && error.message ? error.message : "MCP 서버에 연결하지 못했습니다.";
  const tail = stderr.trim().slice(-500);
  if (!tail) return message;
  return `${message}\n${tail}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isClosed(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === "CONNECTION_CLOSED") return true;
  }
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    return message.includes("connection closed") || message.includes("not connected");
  }
  return false;
}

function sweepIdle() {
  const now = Date.now();
  for (const session of sessions.values()) {
    if (now - session.lastUsed > IDLE_MS) {
      void closeSession(session.id);
    }
  }
}

function oldestSession(): McpSession | undefined {
  let oldest: McpSession | undefined;
  for (const session of sessions.values()) {
    if (!oldest || session.lastUsed < oldest.lastUsed) oldest = session;
  }
  return oldest;
}

function parseKeyValue(text: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf("=");
    if (index <= 0) continue;
    map[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1);
  }
  return map;
}
