import { sanitizeSegments } from "@/lib/chat/model-parts";
import type { ChatMessage, ChatRoom, ToolCall } from "@/lib/chat/types";
import {
  EMPTY_ROOM_TITLE,
  MAX_ROOMS,
  MAX_STORED_MESSAGES,
  ROOM_TITLE_LIMIT,
  ROOMS_STORAGE_KEY,
  SESSION_STORAGE_KEY,
} from "@/lib/chat/types";

export type SessionSnapshot = {
  rooms: ChatRoom[];
  activeId: string;
  messages: ChatMessage[];
  storageWarning: boolean;
};

const EMPTY_MESSAGES: ChatMessage[] = [];

const SERVER_SNAPSHOT: SessionSnapshot = {
  rooms: [],
  activeId: "",
  messages: EMPTY_MESSAGES,
  storageWarning: false,
};

let snapshot: SessionSnapshot = SERVER_SNAPSHOT;
let loaded = false;
let clientReady = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const clientListeners = new Set<() => void>();

export function subscribeSession(listener: () => void) {
  listeners.add(listener);

  const onStorage = (event: StorageEvent) => {
    if (
      event.key !== null &&
      event.key !== ROOMS_STORAGE_KEY &&
      event.key !== SESSION_STORAGE_KEY
    ) {
      return;
    }
    reloadFromStorage();
  };

  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function getSessionSnapshot() {
  if (!clientReady) return SERVER_SNAPSHOT;
  ensureLoaded();
  return snapshot;
}

export function getServerSessionSnapshot() {
  return SERVER_SNAPSHOT;
}

export function updateSessionMessages(
  updater: (messages: ChatMessage[]) => ChatMessage[],
) {
  ensureLoaded();
  const current = activeRoom();
  if (!current) return;

  const next = updater(current.messages);
  if (next === current.messages) return;

  const messages =
    next.length > MAX_STORED_MESSAGES
      ? next.slice(-MAX_STORED_MESSAGES)
      : next;
  replaceRoom(withMessages(current, messages));
}

export function createRoom() {
  ensureLoaded();
  const current = activeRoom();
  if (current && current.messages.length === 0) return current.id;

  const room = createEmptyRoom();
  const rooms = [room, ...snapshot.rooms].slice(0, MAX_ROOMS);
  commit(rooms, room.id);
  return room.id;
}

export function selectRoom(id: string) {
  ensureLoaded();
  if (id === snapshot.activeId) return;
  if (!snapshot.rooms.some((room) => room.id === id)) return;
  commit(snapshot.rooms, id);
}

export function deleteRoom(id: string) {
  ensureLoaded();
  const remaining = snapshot.rooms.filter((room) => room.id !== id);
  if (remaining.length === snapshot.rooms.length) return;

  if (remaining.length === 0) {
    const room = createEmptyRoom();
    commit([room], room.id);
    return;
  }

  const activeId = snapshot.activeId === id ? remaining[0].id : snapshot.activeId;
  commit(remaining, activeId);
}

export function flushSession() {
  if (typeof window === "undefined" || !loaded) return;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  persistNow();
}

export function subscribeClient(listener: () => void) {
  clientListeners.add(listener);
  return () => {
    clientListeners.delete(listener);
  };
}

export function getClientSnapshot() {
  return clientReady;
}

export function getServerClientSnapshot() {
  return false;
}

export function activateClientStore() {
  if (clientReady || typeof window === "undefined") return;
  clientReady = true;
  ensureLoaded();
  emit();
  for (const listener of clientListeners) listener();
}

function ensureLoaded() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  const stored = readStorage();
  if (!stored) {
    const room = createEmptyRoom();
    snapshot = toSnapshot([room], room.id, false);
    return;
  }
  snapshot = toSnapshot(stored.rooms, stored.activeId, false);
}

function reloadFromStorage() {
  const stored = readStorage();
  if (!stored) {
    const room = createEmptyRoom();
    snapshot = toSnapshot([room], room.id, snapshot.storageWarning);
  } else {
    snapshot = toSnapshot(stored.rooms, stored.activeId, snapshot.storageWarning);
  }
  loaded = true;
  emit();
}

function activeRoom() {
  return snapshot.rooms.find((room) => room.id === snapshot.activeId);
}

function replaceRoom(room: ChatRoom) {
  const rooms = snapshot.rooms.map((item) => (item.id === room.id ? room : item));
  commit(rooms, room.id);
}

function commit(rooms: ChatRoom[], activeId: string) {
  snapshot = toSnapshot(sortRooms(rooms), activeId, snapshot.storageWarning);
  emit();
  schedulePersist();
}

function toSnapshot(
  rooms: ChatRoom[],
  activeId: string,
  storageWarning: boolean,
): SessionSnapshot {
  const active = rooms.find((room) => room.id === activeId) ?? rooms[0];
  return {
    rooms,
    activeId: active?.id ?? "",
    messages: active?.messages ?? EMPTY_MESSAGES,
    storageWarning,
  };
}

function sortRooms(rooms: ChatRoom[]) {
  return [...rooms].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function withMessages(room: ChatRoom, messages: ChatMessage[]): ChatRoom {
  return {
    ...room,
    messages,
    title: titleFromMessages(messages),
    updatedAt: new Date().toISOString(),
  };
}

function titleFromMessages(messages: ChatMessage[]) {
  const firstUser = messages.find(
    (message) => message.role === "user" && message.content.trim().length > 0,
  );
  if (!firstUser) return EMPTY_ROOM_TITLE;

  const text = firstUser.content.replace(/\s+/g, " ").trim();
  if (text.length <= ROOM_TITLE_LIMIT) return text;
  return `${text.slice(0, ROOM_TITLE_LIMIT)}…`;
}

function createEmptyRoom(): ChatRoom {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: EMPTY_ROOM_TITLE,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function schedulePersist() {
  if (typeof window === "undefined") return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistNow();
  }, 200);
}

function persistNow() {
  const saved = saveRooms(snapshot.rooms, snapshot.activeId);
  const storageWarning = !saved;
  if (snapshot.storageWarning === storageWarning) return;
  snapshot = { ...snapshot, storageWarning };
  emit();
}

function readStorage(): { rooms: ChatRoom[]; activeId: string } | null {
  const current = readRooms(localStorage.getItem(ROOMS_STORAGE_KEY));
  if (current) return current;

  const legacy = readLegacySession(localStorage.getItem(SESSION_STORAGE_KEY));
  return legacy;
}

function readRooms(raw: string | null) {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 2 || !Array.isArray(parsed.rooms)) {
      return null;
    }

    const rooms = parsed.rooms.filter(isStoredRoom).map(normalizeRoom);
    if (rooms.length === 0) return null;

    const requested = typeof parsed.activeId === "string" ? parsed.activeId : "";
    const activeId = rooms.some((room) => room.id === requested)
      ? requested
      : rooms[0].id;
    return { rooms, activeId };
  } catch {
    return null;
  }
}

function readLegacySession(raw: string | null) {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.messages)) return null;

    const messages = parsed.messages
      .filter(isStoredMessage)
      .slice(-MAX_STORED_MESSAGES);
    if (messages.length === 0) return null;

    const updatedAt =
      typeof parsed.updatedAt === "string"
        ? parsed.updatedAt
        : new Date().toISOString();
    const room: ChatRoom = {
      id: crypto.randomUUID(),
      title: titleFromMessages(messages),
      createdAt: updatedAt,
      updatedAt,
      messages,
    };
    return { rooms: [room], activeId: room.id };
  } catch {
    return null;
  }
}

function saveRooms(rooms: ChatRoom[], activeId: string) {
  const payload = {
    version: 2 as const,
    activeId,
    updatedAt: new Date().toISOString(),
    rooms: rooms.slice(0, MAX_ROOMS).map((room) => ({
      ...room,
      messages: room.messages.slice(-MAX_STORED_MESSAGES).map(normalizeMessage),
    })),
  };

  try {
    localStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(payload));
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

function normalizeRoom(room: ChatRoom): ChatRoom {
  const messages = room.messages
    .filter(isStoredMessage)
    .slice(-MAX_STORED_MESSAGES)
    .map(normalizeMessage);
  return {
    ...room,
    title: room.title.trim() || titleFromMessages(messages),
    messages,
  };
}

function normalizeMessage(message: ChatMessage): ChatMessage {
  const segments = sanitizeSegments(message.segments);
  const tools = storedTools(message.tools);
  const stored: ChatMessage = {
    id: message.id,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
  };
  return {
    ...stored,
    ...(segments ? { segments } : {}),
    ...(tools ? { tools } : {}),
  };
}

function storedTools(tools: ToolCall[] | undefined): ToolCall[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  const stored = tools.slice(0, 8).flatMap((tool) => {
    if (!isStoredTool(tool)) return [];
    const images = tool.images
      ?.filter((image) => image.src.length > 0 && image.src.length <= 20_000)
      .slice(0, 2);
    const argumentsText = JSON.stringify(tool.arguments);
    return [
      {
        id: tool.id.slice(0, 80),
        name: tool.name.slice(0, 120),
        server: tool.server.slice(0, 80),
        arguments:
          argumentsText.length <= 4_000
            ? tool.arguments
            : { note: "매개변수가 저장 한도를 넘어 생략되었습니다." },
        status: tool.status,
        ...(tool.resultText ? { resultText: tool.resultText.slice(0, 4_000) } : {}),
        ...(images && images.length > 0 ? { images } : {}),
      },
    ];
  });
  return stored.length > 0 ? stored : undefined;
}

function isStoredTool(value: ToolCall): boolean {
  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.server === "string" &&
    (value.status === "running" || value.status === "done" || value.status === "error") &&
    typeof value.arguments === "object" &&
    value.arguments !== null &&
    !Array.isArray(value.arguments)
  );
}

function isStoredRoom(value: unknown): value is ChatRoom {
  if (!isRecord(value) || !Array.isArray(value.messages)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function isStoredMessage(value: unknown): value is ChatMessage {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    (value.role === "user" || value.role === "assistant") &&
    typeof value.content === "string" &&
    typeof value.createdAt === "string"
  );
}

function emit() {
  for (const listener of listeners) listener();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
