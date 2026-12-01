import type { InspectorServer } from "@/lib/inspector/types";

export const FILESYSTEM_SERVER_ID = "sample-filesystem";
export const DOCS_SERVER_ID = "sample-docs";

export const SAMPLE_SERVER_IDS = new Set([FILESYSTEM_SERVER_ID, DOCS_SERVER_ID]);

export const sampleServers: InspectorServer[] = [
  {
    id: FILESYSTEM_SERVER_ID,
    name: "filesystem",
    transport: "stdio",
    command: "npx",
    args: "-y\n@modelcontextprotocol/server-filesystem\n/tmp",
    env: "",
    url: "",
    headers: "",
    status: "disconnected",
  },
  {
    id: DOCS_SERVER_ID,
    name: "docs",
    transport: "streamable-http",
    command: "",
    args: "",
    env: "",
    url: "http://127.0.0.1:3001/mcp",
    headers: "",
    status: "disconnected",
  },
];
