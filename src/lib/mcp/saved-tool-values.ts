export type SavedToolField = {
  server: string;
  tool: string;
  name: string;
  raw: string;
  value: unknown;
};

export type SavedToolArgument = {
  server: string;
  tool: string;
  name: string;
  value: unknown;
};

const STORAGE_KEY = "ai-chat:tool-values";
const CHANGE_EVENT = "ai-chat:tool-values";
const MAX_FIELDS = 40;
const MAX_LABEL = 80;
const MAX_RAW = 4_000;
const EMPTY: SavedToolField[] = [];

let cachedRaw = "";
let cachedFields: SavedToolField[] = EMPTY;

export function readSavedToolFields(): SavedToolField[] {
  if (typeof window === "undefined") return EMPTY;
  const raw = localStorage.getItem(STORAGE_KEY) ?? "[]";
  if (raw === cachedRaw) return cachedFields;
  cachedRaw = raw;
  cachedFields = parseStored(raw);
  return cachedFields;
}

export function getServerSavedToolFields(): SavedToolField[] {
  return EMPTY;
}

export function subscribeSavedToolFields(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    listener();
  };
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveToolField(input: SavedToolField): boolean {
  const field = sanitizeSavedToolField(input);
  if (!field) return false;
  const next = readSavedToolFields().filter((item) => !sameField(item, field));
  next.push(field);
  writeFields(next.slice(-MAX_FIELDS));
  return true;
}

export function removeToolField(server: string, tool: string, name: string) {
  const next = readSavedToolFields().filter(
    (item) => item.server !== server || item.tool !== tool || item.name !== name,
  );
  writeFields(next);
}

export function applySavedArguments(
  server: string,
  tool: string,
  args: Record<string, unknown>,
  saved: SavedToolArgument[],
): Record<string, unknown> {
  const next = { ...args };
  for (const field of saved) {
    if (field.server === server && field.tool === tool) next[field.name] = field.value;
  }
  return next;
}

export function sanitizeSavedToolArgument(value: unknown): SavedToolArgument | null {
  if (!isRecord(value)) return null;
  const server = clipLabel(value.server);
  const tool = clipLabel(value.tool);
  const name = clipLabel(value.name);
  const normalized = normalizeValue(value.value);
  if (!server || !tool || !name || normalized === undefined) return null;
  return { server, tool, name, value: normalized };
}

export function rawFromValue(value: unknown): string {
  if (typeof value === "string") return value.slice(0, MAX_RAW);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  const normalized = normalizeValue(value);
  if (normalized === undefined) return "";
  return JSON.stringify(normalized);
}

function sanitizeSavedToolField(value: unknown): SavedToolField | null {
  const argument = sanitizeSavedToolArgument(value);
  if (!argument || !isRecord(value)) return null;
  const raw =
    typeof value.raw === "string" && value.raw.trim() && value.raw.length <= MAX_RAW
      ? value.raw
      : rawFromValue(argument.value);
  if (!raw.trim()) return null;
  return { ...argument, raw };
}

function parseStored(raw: string): SavedToolField[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const fields: SavedToolField[] = [];
    for (const item of parsed) {
      const field = sanitizeSavedToolField(item);
      if (field) fields.push(field);
      if (fields.length === MAX_FIELDS) break;
    }
    return fields.length > 0 ? fields : EMPTY;
  } catch {
    return EMPTY;
  }
}

function writeFields(fields: SavedToolField[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(fields));
  cachedRaw = "";
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function normalizeValue(value: unknown): unknown | undefined {
  if (typeof value === "string") {
    if (!value.trim() || value.length > MAX_RAW) return undefined;
    return value;
  }
  if (typeof value === "number" && !Number.isFinite(value)) return undefined;
  try {
    const text = JSON.stringify(value);
    if (!text || text.length > MAX_RAW) return undefined;
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function clipLabel(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, MAX_LABEL);
}

function sameField(left: SavedToolField, right: SavedToolField) {
  return left.server === right.server && left.tool === right.tool && left.name === right.name;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
