import type { Client } from "@modelcontextprotocol/client";
import type {
  InspectorPrompt,
  InspectorResource,
  InspectorTool,
  ServerCatalog,
  ToolField,
} from "@/lib/inspector/types";

const REQUEST_TIMEOUT_MS = 60_000;

export async function loadCatalog(client: Client): Promise<ServerCatalog> {
  const [tools, resources, prompts] = await Promise.all([
    client.listTools(undefined, { timeout: REQUEST_TIMEOUT_MS }),
    client.listResources(undefined, { timeout: REQUEST_TIMEOUT_MS }),
    client.listPrompts(undefined, { timeout: REQUEST_TIMEOUT_MS }),
  ]);

  return {
    tools: tools.tools.map(toTool),
    resources: resources.resources.map(toResource),
    prompts: prompts.prompts.map(toPrompt),
  };
}

export type InvokeInput =
  | { kind: "tool"; name: string; arguments: Record<string, unknown> }
  | { kind: "resource"; uri: string }
  | { kind: "prompt"; name: string; arguments: Record<string, string> };

export async function invokeOnClient(client: Client, input: InvokeInput): Promise<unknown> {
  if (input.kind === "tool") {
    return client.callTool(
      { name: input.name, arguments: input.arguments },
      { timeout: REQUEST_TIMEOUT_MS },
    );
  }
  if (input.kind === "resource") {
    return client.readResource({ uri: input.uri }, { timeout: REQUEST_TIMEOUT_MS });
  }
  return client.getPrompt(
    { name: input.name, arguments: input.arguments },
    { timeout: REQUEST_TIMEOUT_MS },
  );
}

function toTool(tool: {
  name: string;
  description?: string;
  inputSchema: { properties?: Record<string, unknown>; required?: string[] };
}): InspectorTool {
  const required = new Set(tool.inputSchema.required ?? []);
  const properties = tool.inputSchema.properties ?? {};
  return {
    name: tool.name,
    description: tool.description ?? "",
    fields: Object.entries(properties).map(([name, schema]) =>
      fieldFromSchema(name, schema, required.has(name)),
    ),
  };
}

function toResource(resource: {
  name: string;
  uri: string;
  description?: string;
  mimeType?: string;
}): InspectorResource {
  return {
    name: resource.name,
    uri: resource.uri,
    description: resource.description ?? "",
    mimeType: resource.mimeType ?? "",
  };
}

function toPrompt(prompt: {
  name: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}): InspectorPrompt {
  return {
    name: prompt.name,
    description: prompt.description ?? "",
    fields: (prompt.arguments ?? []).map((argument) => ({
      name: argument.name,
      type: "string",
      description: argument.description ?? "",
      required: Boolean(argument.required),
    })),
  };
}

function fieldFromSchema(name: string, schema: unknown, required: boolean): ToolField {
  const record = isRecord(schema) ? schema : {};
  const description = typeof record.description === "string" ? record.description : "";
  return {
    name,
    type: schemaFieldType(record.type),
    description,
    required,
  };
}

function schemaFieldType(value: unknown): ToolField["type"] {
  const raw = Array.isArray(value) ? value.find((item) => item !== "null") : value;
  if (raw === "string") return "string";
  if (raw === "number" || raw === "integer") return "number";
  if (raw === "boolean") return "boolean";
  return "json";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
