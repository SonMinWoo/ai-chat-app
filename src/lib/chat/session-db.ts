import { sanitizeSegments } from "@/lib/chat/model-parts";
import type { ChatMessage, ChatRoom, ChatRole, ToolCall } from "@/lib/chat/types";
import { EMPTY_ROOM_TITLE } from "@/lib/chat/types";
import { getSupabase } from "@/lib/supabase/client";

export type RemoteSession = {
  rooms: ChatRoom[];
  activeId: string;
};

type RoomRow = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

type MessageRow = {
  id: string;
  room_id: string;
  role: string;
  content: string;
  created_at: string;
  segments: unknown;
  tools: unknown;
  position: number;
};

const signatures = new Map<string, string>();
let lastActive = "";

export function rememberRemoteSession(rooms: ChatRoom[], activeId: string) {
  signatures.clear();
  for (const room of rooms) signatures.set(room.id, roomSignature(room));
  lastActive = activeId;
}

export async function loadRemoteSession(userId: string): Promise<RemoteSession | null> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase 설정이 없습니다.");

  const [roomsResult, messagesResult, settingsResult] = await Promise.all([
    supabase
      .from("chat_rooms")
      .select("id, title, created_at, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("chat_messages")
      .select("id, room_id, role, content, created_at, segments, tools, position")
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    supabase.from("chat_settings").select("active_room_id").eq("user_id", userId).maybeSingle(),
  ]);

  if (roomsResult.error) throw new Error(roomsResult.error.message);
  if (messagesResult.error) throw new Error(messagesResult.error.message);
  if (settingsResult.error) throw new Error(settingsResult.error.message);

  const roomRows = asRows<RoomRow>(roomsResult.data);
  if (roomRows.length === 0) return null;

  const messages = groupMessages(asRows<MessageRow>(messagesResult.data));
  const rooms = roomRows.map((row) => ({
    id: row.id,
    title: row.title.trim() || EMPTY_ROOM_TITLE,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    messages: messages.get(row.id) ?? [],
  }));
  const requested = settingsResult.data?.active_room_id;
  const activeId =
    typeof requested === "string" && rooms.some((room) => room.id === requested)
      ? requested
      : rooms[0].id;
  return { rooms, activeId };
}

export async function saveRemoteSession(
  userId: string,
  rooms: ChatRoom[],
  activeId: string,
): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;

  const changed = rooms.filter((room) => signatures.get(room.id) !== roomSignature(room));
  const removed = [...signatures.keys()].filter((id) => !rooms.some((room) => room.id === id));
  const activeChanged = activeId !== lastActive;
  if (changed.length === 0 && removed.length === 0 && !activeChanged) return true;

  const wrote = await writeSession(supabase, userId, rooms, changed, removed, activeId, activeChanged);
  if (!wrote && signatures.size === 0) {
    await supabase.from("chat_settings").delete().eq("user_id", userId);
    await supabase.from("chat_rooms").delete().eq("user_id", userId);
  }
  return wrote;
}

async function writeSession(
  supabase: NonNullable<ReturnType<typeof getSupabase>>,
  userId: string,
  rooms: ChatRoom[],
  changed: ChatRoom[],
  removed: string[],
  activeId: string,
  activeChanged: boolean,
) {
  if (changed.length > 0) {
    const roomResult = await supabase.from("chat_rooms").upsert(
      changed.map((room) => ({
        id: room.id,
        user_id: userId,
        title: clip(room.title),
        created_at: iso(room.createdAt),
        updated_at: iso(room.updatedAt),
      })),
      { onConflict: "id" },
    );
    if (roomResult.error) return false;

    for (const room of changed) {
      const synced = await syncMessages(supabase, userId, room);
      if (!synced) return false;
    }
  }

  if (activeChanged && activeId) {
    const settingsResult = await supabase.from("chat_settings").upsert(
      { user_id: userId, active_room_id: activeId },
      { onConflict: "user_id" },
    );
    if (settingsResult.error) return false;
  }

  if (removed.length > 0) {
    const deleteResult = await supabase
      .from("chat_rooms")
      .delete()
      .eq("user_id", userId)
      .in("id", removed);
    if (deleteResult.error) return false;
  }

  rememberRemoteSession(rooms, activeId);
  return true;
}

async function syncMessages(
  supabase: NonNullable<ReturnType<typeof getSupabase>>,
  userId: string,
  room: ChatRoom,
) {
  const ids = room.messages.map((message) => message.id);
  if (room.messages.length > 0) {
    const upsertResult = await supabase.from("chat_messages").upsert(
      room.messages.map((message, position) => ({
        id: message.id,
        room_id: room.id,
        user_id: userId,
        role: message.role,
        content: message.content,
        created_at: iso(message.createdAt),
        segments: message.segments ?? null,
        tools: message.tools ?? null,
        position,
      })),
      { onConflict: "id" },
    );
    if (upsertResult.error) return false;
  }

  let query = supabase.from("chat_messages").delete().eq("user_id", userId).eq("room_id", room.id);
  if (ids.length > 0) query = query.not("id", "in", `(${ids.join(",")})`);
  const deleteResult = await query;
  return !deleteResult.error;
}

function groupMessages(rows: MessageRow[]) {
  const grouped = new Map<string, { position: number; message: ChatMessage }[]>();
  for (const row of rows) {
    const message = messageFromRow(row);
    if (!message) continue;
    const list = grouped.get(row.room_id) ?? [];
    list.push({ position: row.position, message });
    grouped.set(row.room_id, list);
  }

  const messages = new Map<string, ChatMessage[]>();
  for (const [roomId, list] of grouped) {
    list.sort((left, right) => left.position - right.position);
    messages.set(
      roomId,
      list.map((item) => item.message),
    );
  }
  return messages;
}

function messageFromRow(row: MessageRow): ChatMessage | null {
  if (!isRole(row.role) || typeof row.content !== "string" || typeof row.id !== "string") {
    return null;
  }
  const message: ChatMessage = {
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: iso(row.created_at),
  };
  const segments = sanitizeSegments(row.segments);
  const tools = toolsFromJson(row.tools);
  if (segments) message.segments = segments;
  if (tools) message.tools = tools;
  return message;
}

function toolsFromJson(value: unknown): ToolCall[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tools: ToolCall[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== "string" || typeof item.name !== "string" || typeof item.server !== "string") {
      continue;
    }
    if (item.status !== "running" && item.status !== "done" && item.status !== "error") continue;
    if (!isRecord(item.arguments)) continue;
    const tool: ToolCall = {
      id: item.id,
      name: item.name,
      server: item.server,
      arguments: item.arguments,
      status: item.status,
    };
    if (typeof item.resultText === "string") tool.resultText = item.resultText;
    if (Array.isArray(item.images)) {
      const images = item.images.flatMap((image) => {
        if (!isRecord(image) || typeof image.src !== "string" || typeof image.mimeType !== "string") {
          return [];
        }
        return [{ src: image.src, mimeType: image.mimeType }];
      });
      if (images.length > 0) tool.images = images;
    }
    tools.push(tool);
  }
  return tools.length > 0 ? tools : undefined;
}

function roomSignature(room: ChatRoom) {
  return JSON.stringify({
    title: room.title,
    updatedAt: room.updatedAt,
    messages: room.messages,
  });
}

function asRows<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function iso(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return new Date().toISOString();
  return date.toISOString();
}

function clip(title: string) {
  const trimmed = title.trim();
  if (!trimmed) return EMPTY_ROOM_TITLE;
  return trimmed.slice(0, 80);
}

function isRole(value: string): value is ChatRole {
  return value === "user" || value === "assistant";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
