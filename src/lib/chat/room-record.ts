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

const TITLE_LIMIT = 80;

export function readLocalSession(): { rooms: ChatRoom[]; activeId: string } | null {
  if (typeof window === "undefined") return null;
  const current = readRooms(localStorage.getItem(ROOMS_STORAGE_KEY));
  if (current) return current;
  return readLegacySession(localStorage.getItem(SESSION_STORAGE_KEY));
}

export function clearLocalSession() {
  localStorage.removeItem(ROOMS_STORAGE_KEY);
  localStorage.removeItem(SESSION_STORAGE_KEY);
}

export function prepareRooms(rooms: ChatRoom[], activeId: string) {
  const next = sortRooms(rooms).slice(0, MAX_ROOMS).map((room) => normalizeRoom(room));
  const active = next.find((room) => room.id === activeId)?.id ?? next[0]?.id ?? "";
  return { rooms: next, activeId: active };
}

export function sortRooms(rooms: ChatRoom[]) {
  return [...rooms].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function withMessages(room: ChatRoom, messages: ChatMessage[]): ChatRoom {
  return {
    ...room,
    messages,
    title: titleFromMessages(messages),
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyRoom(): ChatRoom {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: EMPTY_ROOM_TITLE,
    createdAt: now,
    updatedAt: now,
    messages: [],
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

function clipTitle(title: string) {
  const trimmed = title.trim();
  if (!trimmed) return EMPTY_ROOM_TITLE;
  if (trimmed.length <= TITLE_LIMIT) return trimmed;
  return `${trimmed.slice(0, TITLE_LIMIT - 1)}…`;
}

function normalizeRoom(room: ChatRoom): ChatRoom {
  const messages = room.messages
    .filter(isStoredMessage)
    .slice(-MAX_STORED_MESSAGES)
    .map(normalizeMessage);
  return {
    ...room,
    title: clipTitle(room.title.trim() || titleFromMessages(messages)),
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
    const activeId = rooms.some((room) => room.id === requested) ? requested : rooms[0].id;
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

    const messages = parsed.messages.filter(isStoredMessage).slice(-MAX_STORED_MESSAGES);
    if (messages.length === 0) return null;

    const updatedAt =
      typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString();
    const room: ChatRoom = {
      id: crypto.randomUUID(),
      title: titleFromMessages(messages),
      createdAt: updatedAt,
      updatedAt,
      messages,
    };
    return { rooms: [normalizeRoom(room)], activeId: room.id };
  } catch {
    return null;
  }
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
