import type { McpTransport, ServerDraft } from "@/lib/inspector/types";

const EXAMPLE_CONFIG = {
  mcpServers: {
    filesystem: {
      type: "stdio",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"],
    },
    docs: {
      type: "streamable-http",
      url: "http://127.0.0.1:3001/mcp",
    },
  },
};

export const exampleMcpConfig = JSON.stringify(EXAMPLE_CONFIG, null, 2);

export function validateServerInput(
  input: ServerDraft,
  takenNames: string[],
): string | null {
  const name = input.name.trim();
  if (!name) return "이름을 입력하세요.";
  if (takenNames.some((taken) => taken.trim() === name)) {
    return "같은 이름의 서버가 있습니다.";
  }
  if (input.transport === "stdio") {
    if (!input.command.trim()) return "명령을 입력하세요.";
    if (hasInvalidKeyValue(input.env)) {
      return "환경 변수는 한 줄에 Key=Value 형식이어야 합니다.";
    }
    return null;
  }
  const urlError = validateUrl(input.url);
  if (urlError) return urlError;
  if (hasInvalidKeyValue(input.headers)) {
    return "헤더는 한 줄에 Key=Value 형식이어야 합니다.";
  }
  return null;
}

export function normalizeDraft(input: ServerDraft): ServerDraft {
  return {
    name: input.name.trim(),
    transport: input.transport,
    command: input.command.trim(),
    args: nonEmptyLines(input.args).join("\n"),
    env: keyValueText(input.env),
    url: input.url.trim(),
    headers: keyValueText(input.headers),
  };
}

export function serializeMcpConfig(servers: ServerDraft[]): string {
  const mcpServers: Record<string, unknown> = {};
  for (const server of servers) {
    const draft = normalizeDraft(server);
    if (draft.transport === "stdio") {
      const args = nonEmptyLines(draft.args);
      const env = keyValueMap(draft.env);
      mcpServers[draft.name] = {
        type: "stdio",
        command: draft.command,
        ...(args.length > 0 ? { args } : {}),
        ...(env ? { env } : {}),
      };
      continue;
    }
    const headers = keyValueMap(draft.headers);
    mcpServers[draft.name] = {
      type: "streamable-http",
      url: draft.url,
      ...(headers ? { headers } : {}),
    };
  }
  return JSON.stringify({ mcpServers }, null, 2);
}

export function parseMcpConfig(
  raw: string,
): { ok: true; servers: ServerDraft[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    return { ok: false, error: "JSON 형식이 올바르지 않습니다." };
  }
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) {
    return { ok: false, error: "최상위에 mcpServers 객체가 필요합니다." };
  }

  const servers: ServerDraft[] = [];
  for (const [name, value] of Object.entries(parsed.mcpServers)) {
    const label = name.trim() || "이름 없는 서버";
    if (!name.trim()) return { ok: false, error: "서버 이름이 비어 있습니다." };
    if (!isRecord(value)) {
      return { ok: false, error: `${label} 설정이 객체가 아닙니다.` };
    }
    const transport = readTransport(value);
    if (!transport) {
      return { ok: false, error: `${label}에 type, command, url 중 하나가 필요합니다.` };
    }
    const args = readArgs(value.args, label);
    if (!args.ok) return args;
    const env = readMap(value.env, `${label}의 env`);
    if (!env.ok) return env;
    const headers = readMap(value.headers, `${label}의 headers`);
    if (!headers.ok) return headers;
    servers.push({
      name: name.trim(),
      transport,
      command: typeof value.command === "string" ? value.command : "",
      args: args.text,
      env: env.text,
      url: typeof value.url === "string" ? value.url : "",
      headers: headers.text,
    });
  }
  if (servers.length === 0) return { ok: false, error: "가져올 서버가 없습니다." };
  return { ok: true, servers };
}

function validateUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "URL을 입력하세요.";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "URL은 http 또는 https여야 합니다.";
    }
  } catch {
    return "URL 형식이 올바르지 않습니다.";
  }
  return null;
}

function hasInvalidKeyValue(text: string): boolean {
  return text.split("\n").some((line) => {
    const trimmed = line.trim();
    if (!trimmed) return false;
    return trimmed.indexOf("=") <= 0;
  });
}

function nonEmptyLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function keyValueText(text: string): string {
  return nonEmptyLines(text)
    .filter((line) => line.indexOf("=") > 0)
    .join("\n");
}

function keyValueMap(text: string): Record<string, string> | undefined {
  const map: Record<string, string> = {};
  for (const line of nonEmptyLines(text)) {
    const index = line.indexOf("=");
    if (index <= 0) continue;
    map[line.slice(0, index).trim()] = line.slice(index + 1);
  }
  return Object.keys(map).length > 0 ? map : undefined;
}

function readTransport(value: Record<string, unknown>): McpTransport | null {
  if (value.type === "stdio") return "stdio";
  if (value.type === "streamable-http" || value.type === "http") return "streamable-http";
  if (typeof value.url === "string" && value.url.trim()) return "streamable-http";
  if (typeof value.command === "string") return "stdio";
  return null;
}

function readArgs(
  value: unknown,
  label: string,
): { ok: true; text: string } | { ok: false; error: string } {
  if (value === undefined) return { ok: true, text: "" };
  if (typeof value === "string") return { ok: true, text: value };
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    return { ok: false, error: `${label}의 args는 문자열 배열이어야 합니다.` };
  }
  return { ok: true, text: value.join("\n") };
}

function readMap(
  value: unknown,
  label: string,
): { ok: true; text: string } | { ok: false; error: string } {
  if (value === undefined) return { ok: true, text: "" };
  if (!isRecord(value)) return { ok: false, error: `${label}는 객체여야 합니다.` };
  const lines: string[] = [];
  for (const [key, entry] of Object.entries(value)) {
    if (
      typeof entry !== "string" &&
      typeof entry !== "number" &&
      typeof entry !== "boolean"
    ) {
      return { ok: false, error: `${label}의 ${key} 값은 문자열이어야 합니다.` };
    }
    lines.push(`${key}=${String(entry)}`);
  }
  return { ok: true, text: lines.join("\n") };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
