import { reportStorageResult } from "@/lib/chat/session-storage";
import { loadToolFields, saveToolFields } from "@/lib/mcp/tool-values-db";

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

let fields: SavedToolField[] = EMPTY;
let ready = false;
let dirty = false;
let inFlight = false;
let reloadQueued = false;
let userId: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistChain: Promise<void> = Promise.resolve();
let epoch = 0;
const pending: Array<(current: SavedToolField[]) => SavedToolField[]> = [];

export function readSavedToolFields(): SavedToolField[] {
  return fields;
}

export function getServerSavedToolFields(): SavedToolField[] {
  return EMPTY;
}

export function subscribeSavedToolFields(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

export function saveToolField(input: SavedToolField): boolean {
  const field = sanitizeSavedToolField(input);
  if (!field) return false;
  mutate((current) => {
    const next = current.filter((item) => !sameField(item, field));
    next.push(field);
    return next.slice(-MAX_FIELDS);
  });
  return true;
}

export function removeToolField(server: string, tool: string, name: string) {
  mutate((current) =>
    current.filter((item) => item.server !== server || item.tool !== tool || item.name !== name),
  );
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

export function failToolHydration() {
  if (ready) return;
  if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY);
  let next = EMPTY;
  for (const apply of pending.splice(0)) next = apply(next);
  fields = next;
  ready = true;
  userId = null;
  emit();
}

export function resetToolStore() {
  epoch += 1;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY);
  fields = EMPTY;
  pending.splice(0);
  ready = false;
  dirty = false;
  inFlight = false;
  reloadQueued = false;
  userId = null;
  emit();
}

export async function hydrateToolFields(id: string) {
  if (ready) return;
  const gen = epoch;
  userId = id;
  try {
    if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY);
    const remote = await loadToolFields(id);
    if (gen !== epoch) return;
    let next = remote;

    const edits = pending.splice(0);
    for (const apply of edits) next = apply(next);
    fields = next;
    ready = true;
    emit();
    if (edits.length > 0) {
      dirty = true;
      enqueuePersist();
    }
  } catch {
    if (gen === epoch) failToolHydration();
  }
}

export async function reloadToolFields() {
  if (!ready || !userId || dirty || inFlight || persistTimer) {
    reloadQueued = true;
    return;
  }

  try {
    const remote = await loadToolFields(userId);
    if (dirty || inFlight || persistTimer) {
      reloadQueued = true;
      return;
    }
    if (JSON.stringify(remote) === JSON.stringify(fields)) return;
    fields = remote;
    emit();
  } catch {
    reloadQueued = true;
  }
}

function mutate(apply: (current: SavedToolField[]) => SavedToolField[]) {
  if (!ready) {
    pending.push(apply);
    fields = apply(fields);
    emit();
    return;
  }
  fields = apply(fields);
  dirty = true;
  emit();
  schedulePersist();
}

function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    enqueuePersist();
  }, 200);
}

function enqueuePersist() {
  persistChain = persistChain.then(() => persistFields());
}

async function persistFields() {
  const gen = epoch;
  if (!userId) {
    reportStorageResult(false);
    return;
  }
  const id = userId;
  inFlight = true;
  const saved = await saveToolFields(id, fields);
  inFlight = false;
  if (gen !== epoch) return;
  if (saved) {
    dirty = false;
    localStorage.removeItem(STORAGE_KEY);
  }
  reportStorageResult(saved);
  if (reloadQueued && !dirty && !persistTimer && !inFlight) {
    reloadQueued = false;
    await reloadToolFields();
  }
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

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
