export type McpTransport = "stdio" | "streamable-http";

export type ServerDraft = {
  name: string;
  transport: McpTransport;
  command: string;
  args: string;
  env: string;
  url: string;
  headers: string;
};

export type InspectorServer = ServerDraft & {
  id: string;
  status: "connected" | "disconnected";
  sessionId?: string;
};

export type ToolField = {
  name: string;
  type: "string" | "number" | "boolean" | "json";
  description: string;
  required: boolean;
};

export type InspectorTool = {
  name: string;
  description: string;
  fields: ToolField[];
};

export type InspectorResource = {
  name: string;
  uri: string;
  description: string;
  mimeType: string;
};

export type InspectorPrompt = {
  name: string;
  description: string;
  fields: ToolField[];
};

export type ServerCatalog = {
  tools: InspectorTool[];
  resources: InspectorResource[];
  prompts: InspectorPrompt[];
};

export type CapabilityTab = "tools" | "resources" | "prompts";

export const EMPTY_CATALOG: ServerCatalog = {
  tools: [],
  resources: [],
  prompts: [],
};
