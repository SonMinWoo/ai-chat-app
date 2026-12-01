import type { Content, FunctionCall, GenerateContentResponse, Part } from "@google/genai";
import { ChatRequestError, isAbortError } from "@/lib/chat/errors";
import { buildGeminiTurns, pushChunkSegment, sanitizeSegments } from "@/lib/chat/model-parts";
import type { IncomingMessage, ModelPart, StreamEvent, ToolCall } from "@/lib/chat/types";
import { historyInstruction, openGeminiStream, TOOL_INSTRUCTION } from "@/lib/gemini/stream-reply";
import { callChatTool, loadChatTools, type ChatTool } from "@/lib/mcp/chat-tools";
import type { ConnectedSession } from "@/lib/mcp/connected-sessions";
import { applySavedArguments, type SavedToolArgument } from "@/lib/mcp/saved-tool-values";
import { presentResponse } from "@/lib/inspector/response-media";

const MAX_TOOL_ROUNDS = 3;
const CARD_TEXT_LIMIT = 4_000;
const MODEL_TEXT_LIMIT = 12_000;
const IMAGE_SRC_LIMIT = 1_500_000;

type Send = (event: StreamEvent) => void;

export async function runChatTurn(options: {
  messages: IncomingMessage[];
  sessions: ConnectedSession[];
  savedTools: SavedToolArgument[];
  signal: AbortSignal;
  send: Send;
}) {
  const tools = options.sessions.length > 0 ? await loadChatTools(options.sessions) : [];
  const contents: Content[] = buildGeminiTurns(options.messages);
  if (contents.length === 0 || contents.at(-1)?.role !== "user") {
    throw new ChatRequestError("BAD_REQUEST");
  }

  for (let round = 0; round < MAX_TOOL_ROUNDS + 1; round += 1) {
    if (options.signal.aborted) return;
    const allowTools = round < MAX_TOOL_ROUNDS && tools.length > 0;
    const stream = await openGeminiStream({
      contents,
      signal: options.signal,
      systemInstruction: allowTools ? TOOL_INSTRUCTION : historyInstruction(),
      tools: allowTools
        ? tools.map((tool) => ({
            name: tool.declarationName,
            description: toolDescription(tool, options.savedTools),
            parametersJsonSchema: tool.parameters,
          }))
        : undefined,
    });

    const segments: ModelPart[][] = [];
    const modelParts: Part[] = [];
    let roundText = "";
    for await (const chunk of stream) {
      if (options.signal.aborted) return;
      modelParts.push(...readParts(chunk));
      pushChunkSegment(chunk, segments);
      if (chunk.text) {
        roundText += chunk.text;
        options.send({ type: "delta", text: chunk.text });
      }
    }

    const calls = uniqueCalls(modelParts);
    if (!allowTools || calls.length === 0) {
      const replay = sanitizeSegments(segments);
      if (replay) options.send({ type: "context", segments: replay });
      return;
    }

    if (roundText) options.send({ type: "clear" });

    const responses = await runCalls(calls, tools, options.savedTools, options.signal, options.send);
    if (options.signal.aborted) return;
    contents.push({ role: "model", parts: modelParts });
    contents.push({ role: "user", parts: responses });
  }
}

async function runCalls(
  calls: FunctionCall[],
  tools: ChatTool[],
  savedTools: SavedToolArgument[],
  signal: AbortSignal,
  send: Send,
): Promise<Part[]> {
  const parts: Part[] = [];
  for (const call of calls) {
    if (signal.aborted) break;
    const name = call.name ?? "tool";
    const known = tools.find((tool) => tool.declarationName === name);
    const args = applySavedArguments(
      known?.server ?? "",
      known?.name ?? name,
      isRecord(call.args) ? call.args : {},
      savedTools,
    );
    const id = call.id ?? crypto.randomUUID();
    send({
      type: "tool",
      call: {
        id,
        name: known?.name ?? name,
        server: known?.server ?? "",
        arguments: args,
        status: "running",
      },
    });

    try {
      const { result } = await callChatTool(tools, name, args);
      const presented = presentToolResult(result);
      send({
        type: "tool",
        call: {
          id,
          name: known?.name ?? name,
          server: known?.server ?? "",
          arguments: args,
          status: presented.failed ? "error" : "done",
          resultText: presented.resultText,
          ...(presented.images.length > 0 ? { images: presented.images } : {}),
        },
      });
      parts.push({
        functionResponse: {
          name,
          id: call.id,
          response: presented.modelOutput,
        },
      });
    } catch (error) {
      if (signal.aborted || isAbortError(error)) break;
      const message = error instanceof Error ? error.message : "MCP 도구 실행에 실패했습니다.";
      send({
        type: "tool",
        call: {
          id,
          name: known?.name ?? name,
          server: known?.server ?? "",
          arguments: args,
          status: "error",
          resultText: message,
        },
      });
      parts.push({
        functionResponse: {
          name,
          id: call.id,
          response: { error: message.slice(0, 500) },
        },
      });
    }
  }
  return parts;
}

function presentToolResult(result: unknown): {
  failed: boolean;
  resultText: string;
  images: NonNullable<ToolCall["images"]>;
  modelOutput: Record<string, unknown>;
} {
  const presented = presentResponse(result);
  const images = presented.images
    .filter((image) => image.src.length <= IMAGE_SRC_LIMIT)
    .slice(0, 2);
  return {
    failed: isRecord(result) && result.isError === true,
    resultText: clip(presented.text, CARD_TEXT_LIMIT),
    images,
    modelOutput: {
      output: clip(presented.text, MODEL_TEXT_LIMIT),
      ...(images.length > 0 ? { images: images.map((image) => image.mimeType) } : {}),
    },
  };
}

function readParts(chunk: GenerateContentResponse): Part[] {
  const parts = chunk.candidates?.[0]?.content?.parts;
  return Array.isArray(parts) ? parts : [];
}

function uniqueCalls(parts: Part[]): FunctionCall[] {
  const calls: FunctionCall[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const call = part.functionCall;
    if (!call?.name) continue;
    const key = call.id ?? `${call.name}:${JSON.stringify(call.args ?? {})}`;
    if (seen.has(key)) continue;
    seen.add(key);
    calls.push(call);
  }
  return calls;
}

function toolDescription(tool: ChatTool, saved: SavedToolArgument[]) {
  const fixed = saved.filter((field) => field.server === tool.server && field.tool === tool.name);
  const fixedText =
    fixed.length > 0
      ? ` 사용자가 저장한 값: ${fixed
          .map((field) => `${field.name}=${clip(JSON.stringify(field.value) ?? "", 60)}`)
          .join(", ")}. 이 인자는 그 값으로 고정된다.`
      : "";
  return `[${tool.server}] ${tool.description || tool.name}${fixedText}`.slice(0, 1024);
}

function clip(value: string, limit: number) {
  return value.length > limit ? `${value.slice(0, limit)}…` : value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
