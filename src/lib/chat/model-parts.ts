import type { IncomingMessage, ModelPart } from "@/lib/chat/types";
import { MAX_HISTORY_TEXT, MAX_MESSAGE_LENGTH } from "@/lib/chat/types";

const MAX_SEGMENTS = 120;
const SEGMENT_HEAD = 24;
const MAX_PARTS = 8;
const MAX_PART_TEXT = 16_000;
const MAX_SIGNATURE = 12_000;
const MAX_MODEL_TURNS = 200;

export type GeminiTurn = {
  role: "user" | "model";
  parts: ModelPart[];
};

export function sanitizeSegments(value: unknown): ModelPart[][] | undefined {
  if (!Array.isArray(value)) return undefined;

  const source =
    value.length > MAX_SEGMENTS
      ? [
          ...value.slice(0, SEGMENT_HEAD),
          ...value.slice(value.length - (MAX_SEGMENTS - SEGMENT_HEAD)),
        ]
      : value;

  const segments: ModelPart[][] = [];
  for (const segment of source) {
    const parts = sanitizeSegment(segment);
    if (parts) segments.push(parts);
  }

  return segments.length > 0 ? segments : undefined;
}

export function pushChunkSegment(chunk: unknown, segments: ModelPart[][]) {
  const parts = readCandidateParts(chunk);
  const segment = parts ? sanitizeSegment(parts) : undefined;
  if (segment) segments.push(segment);
}

export function buildGeminiTurns(messages: IncomingMessage[]): GeminiTurn[] {
  const turns: GeminiTurn[] = [];

  for (const message of messages) {
    const next = turnsForMessage(message);
    if (next.length === 0) continue;

    const previous = turns.at(-1);
    if (previous?.role === "user" && next[0]?.role === "user") {
      previous.parts = [
        { text: joinText(previous.parts[0]?.text, next[0].parts[0]?.text) },
      ];
      turns.push(...next.slice(1));
      continue;
    }

    turns.push(...next);
  }

  return capTurns(turns);
}

function turnsForMessage(message: IncomingMessage): GeminiTurn[] {
  if (message.role === "assistant") {
    const segments = sanitizeSegments(message.segments);
    if (segments) {
      return segments.map((parts) => ({ role: "model", parts }));
    }

    const text = clip(message.content, MAX_HISTORY_TEXT);
    return text ? [{ role: "model", parts: [{ text }] }] : [];
  }

  const text = clip(message.content, MAX_MESSAGE_LENGTH);
  return text ? [{ role: "user", parts: [{ text }] }] : [];
}

function capTurns(turns: GeminiTurn[]) {
  const limited = turns.length > MAX_MODEL_TURNS ? turns.slice(-MAX_MODEL_TURNS) : turns;
  const start = limited.findIndex((turn) => turn.role === "user");
  if (start < 0) return [];
  return start === 0 ? limited : limited.slice(start);
}

function sanitizeSegment(value: unknown): ModelPart[] | undefined {
  if (!Array.isArray(value)) return undefined;

  const parts: ModelPart[] = [];
  for (const part of value.slice(0, MAX_PARTS)) {
    const sanitized = sanitizePart(part);
    if (sanitized) parts.push(sanitized);
  }

  return parts.length > 0 ? parts : undefined;
}

function sanitizePart(value: unknown): ModelPart | undefined {
  if (typeof value !== "object" || value === null) return undefined;

  const record = value as Record<string, unknown>;
  const part: ModelPart = {};

  if (typeof record.text === "string" && record.text.length > 0) {
    part.text = record.text.slice(0, MAX_PART_TEXT);
  }
  if (record.thought === true) part.thought = true;
  if (
    typeof record.thoughtSignature === "string" &&
    record.thoughtSignature.length > 0 &&
    record.thoughtSignature.length <= MAX_SIGNATURE
  ) {
    part.thoughtSignature = record.thoughtSignature;
  }

  if (!part.text && !part.thoughtSignature) return undefined;
  return part;
}

function readCandidateParts(chunk: unknown): unknown {
  if (typeof chunk !== "object" || chunk === null || !("candidates" in chunk)) {
    return undefined;
  }

  const candidates = (chunk as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return undefined;

  const first = candidates[0];
  if (typeof first !== "object" || first === null || !("content" in first)) {
    return undefined;
  }

  const content = (first as { content?: unknown }).content;
  if (typeof content !== "object" || content === null || !("parts" in content)) {
    return undefined;
  }

  return (content as { parts?: unknown }).parts;
}

function joinText(previous: string | undefined, added: string | undefined) {
  return [previous, added]
    .filter((text): text is string => Boolean(text && text.trim()))
    .join("\n\n")
    .slice(0, MAX_HISTORY_TEXT);
}

function clip(value: string, limit: number) {
  const text = value.trim();
  if (!text) return "";
  return text.length > limit ? text.slice(0, limit) : text;
}
