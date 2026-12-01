import type {
  CapabilityTab,
  McpTransport,
  ServerCatalog,
  ServerDraft,
} from "@/lib/inspector/types";

export function transportLabel(transport: McpTransport): string {
  return transport === "stdio" ? "STDIO" : "Streamable HTTP";
}

export function serverTarget(server: ServerDraft): string {
  if (server.transport === "stdio") {
    const args = server.args
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    return [server.command.trim(), ...args].filter(Boolean).join(" ");
  }
  return server.url.trim();
}

export function firstCapabilityKey(
  tab: CapabilityTab,
  catalog: ServerCatalog,
): string | null {
  if (tab === "tools") return catalog.tools[0]?.name ?? null;
  if (tab === "resources") return catalog.resources[0]?.uri ?? null;
  return catalog.prompts[0]?.name ?? null;
}

export function isCapabilityTab(value: unknown): value is CapabilityTab {
  return value === "tools" || value === "resources" || value === "prompts";
}
