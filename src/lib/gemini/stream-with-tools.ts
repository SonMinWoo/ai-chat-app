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

  let provisional = false;
  for (let round = 0; round < MAX_TOOL_ROUNDS + 1; round += 1) {
    if (options.signal.aborted) return;
    const allowTools = round < MAX_TOOL_ROUNDS && tools.length > 0;
    // The tool text is already on screen. Don't wait out a stalled follow-up.
    const signal = provisional
      ? AbortSignal.any([options.signal, AbortSignal.timeout(25_000)])
      : options.signal;
    let stream;
    try {
      stream = await openGeminiStream({
        contents,
        signal,
        systemInstruction: allowTools ? TOOL_INSTRUCTION : historyInstruction(),
        tools: allowTools
          ? tools.map((tool) => ({
              name: tool.declarationName,
              description: toolDescription(tool, options.savedTools),
              parametersJsonSchema: tool.parameters,
            }))
          : undefined,
      });
    } catch (error) {
      if (options.signal.aborted || isAbortError(error)) return;
      if (provisional) return;
      throw error;
    }

    const segments: ModelPart[][] = [];
    const modelParts: Part[] = [];
    let roundText = "";
    try {
      for await (const chunk of stream) {
        if (options.signal.aborted) return;
        modelParts.push(...readParts(chunk));
        pushChunkSegment(chunk, segments);
        if (!chunk.text) continue;
        if (provisional) {
          options.send({ type: "clear" });
          provisional = false;
          roundText = "";
        }
        roundText += chunk.text;
        options.send({ type: "delta", text: chunk.text });
      }
    } catch (error) {
      if (options.signal.aborted || isAbortError(error)) return;
      if (provisional) return;
      throw error;
    }

    const calls = uniqueCalls(modelParts);
    if (!allowTools || calls.length === 0) {
      const replay = sanitizeSegments(segments);
      if (replay) options.send({ type: "context", segments: replay });
      return;
    }

    if (roundText) {
      options.send({ type: "clear" });
      provisional = false;
    }

    const { parts, speech } = await runCalls(
      calls,
      tools,
      options.savedTools,
      options.signal,
      options.send,
    );
    if (options.signal.aborted) return;
    if (speech) {
      options.send({ type: "delta", text: speech });
      provisional = true;
    }
    const history = historyParts(modelParts);
    if (history.length === 0 || parts.length === 0) return;
    contents.push({ role: "model", parts: history });
    contents.push({ role: "user", parts });
  }
}

async function runCalls(
  calls: FunctionCall[],
  tools: ChatTool[],
  savedTools: SavedToolArgument[],
  signal: AbortSignal,
  send: Send,
): Promise<{ parts: Part[]; speech: string }> {
  const parts: Part[] = [];
  const speeches: string[] = [];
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
      if (!presented.failed && presented.speech) speeches.push(presented.speech);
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
  return { parts, speech: speeches.join("\n\n") };
}

function presentToolResult(result: unknown): {
  failed: boolean;
  speech: string;
  resultText: string;
  images: NonNullable<ToolCall["images"]>;
  modelOutput: Record<string, unknown>;
} {
  const presented = presentResponse(result);
  const speech = speechFrom(result);
  const images = presented.images
    .filter((image) => image.src.length <= IMAGE_SRC_LIMIT)
    .slice(0, 2);
  return {
    failed: isRecord(result) && result.isError === true,
    speech,
    resultText: clip(presented.text, CARD_TEXT_LIMIT),
    images,
    modelOutput: {
      output: clip(speech || presented.text, MODEL_TEXT_LIMIT),
      ...(images.length > 0 ? { images: images.map((image) => image.mimeType) } : {}),
    },
  };
}

function speechFrom(result: unknown): string {
  if (!isRecord(result) || !Array.isArray(result.content)) return "";
  const lines = result.content.flatMap((item) => {
    if (!isRecord(item) || item.type !== "text" || typeof item.text !== "string") return [];
    const text = item.text.trim();
    return text ? [text] : [];
  });
  return lines.join("\n\n");
}

function historyParts(parts: Part[]): Part[] {
  const calls: Part[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const call = part.functionCall;
    if (!call?.name) continue;
    const key = call.id ?? `${call.name}:${JSON.stringify(call.args ?? {})}`;
    const existing = calls.find((item) => {
      const current = item.functionCall;
      const currentKey = current?.id ?? `${current?.name}:${JSON.stringify(current?.args ?? {})}`;
      return currentKey === key;
    });
    if (seen.has(key)) {
      if (existing && !existing.thoughtSignature && part.thoughtSignature) {
        existing.thoughtSignature = part.thoughtSignature;
      }
      continue;
    }
    seen.add(key);
    calls.push({
      functionCall: call,
      ...(part.thoughtSignature ? { thoughtSignature: part.thoughtSignature } : {}),
    });
  }

  const signature = calls.find((part) => part.thoughtSignature)?.thoughtSignature;
  calls.forEach((part, index) => {
    if (index === 0) {
      if (!part.thoughtSignature && signature) part.thoughtSignature = signature;
      return;
    }
    delete part.thoughtSignature;
  });

  const text = parts
    .filter((part) => part.thought !== true && typeof part.text === "string" && part.text.trim())
    .map((part) => part.text)
    .join("");
  if (text) calls.push({ text });
  return calls;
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
