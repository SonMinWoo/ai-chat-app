import {
  loadRemoteSession,
  rememberRemoteSession,
  saveRemoteSession,
} from "@/lib/chat/session-db";
import {
  clearLocalSession,
  createEmptyRoom,
  prepareRooms,
  readLocalSession,
  sortRooms,
  withMessages,
} from "@/lib/chat/room-record";
import type { ChatMessage, ChatRoom } from "@/lib/chat/types";
import { MAX_ROOMS, MAX_STORED_MESSAGES } from "@/lib/chat/types";
import { startBrowserStore } from "@/lib/storage/browser-store";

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
let sessionUserId: string | null = null;
let revision = 0;
let savedRevision = 0;
let reloadQueued = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistChain: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
const clientListeners = new Set<() => void>();

export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSessionSnapshot() {
  if (!clientReady) return SERVER_SNAPSHOT;
  return snapshot;
}

export function getServerSessionSnapshot() {
  return SERVER_SNAPSHOT;
}

export function updateSessionMessages(
  updater: (messages: ChatMessage[]) => ChatMessage[],
) {
  if (!loaded) return;
  const current = activeRoom();
  if (!current) return;

  const next = updater(current.messages);
  if (next === current.messages) return;

  const messages =
    next.length > MAX_STORED_MESSAGES ? next.slice(-MAX_STORED_MESSAGES) : next;
  replaceRoom(withMessages(current, messages));
}

export function createRoom() {
  if (!loaded) return;
  const current = activeRoom();
  if (current && current.messages.length === 0) return current.id;

  const room = createEmptyRoom();
  const rooms = [room, ...snapshot.rooms].slice(0, MAX_ROOMS);
  commit(rooms, room.id);
  return room.id;
}

export function selectRoom(id: string) {
  if (!loaded) return;
  if (id === snapshot.activeId) return;
  if (!snapshot.rooms.some((room) => room.id === id)) return;
  commit(snapshot.rooms, id);
}

export function deleteRoom(id: string) {
  if (!loaded) return;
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
  enqueuePersist();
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
  if (typeof window === "undefined") return;
  startBrowserStore();
}

export function reportStorageResult(ok: boolean) {
  const storageWarning = !ok;
  if (snapshot.storageWarning === storageWarning) return;
  snapshot = { ...snapshot, storageWarning };
  if (clientReady) emit();
}

export function failHydration() {
  if (clientReady) return;
  const local = readLocalSession();
  const prepared = local ? prepareRooms(local.rooms, local.activeId) : null;
  const fallback = prepared ?? { rooms: [createEmptyRoom()], activeId: "" };
  snapshot = toSnapshot(fallback.rooms, fallback.activeId || fallback.rooms[0].id, true);
  loaded = true;
  clientReady = true;
  revision = 0;
  savedRevision = -1;
  emit();
  notifyClients();
}

export async function hydrateSession(userId: string) {
  if (clientReady || typeof window === "undefined") return;
  sessionUserId = userId;
  try {
    const local = readLocalSession();
    const remote = await loadRemoteSession(userId);
    if (remote) {
      finishHydration(remote.rooms, remote.activeId, snapshot.storageWarning, true);
      return;
    }

    if (local) {
      const prepared = prepareRooms(local.rooms, local.activeId);
      const saved = await saveRemoteSession(userId, prepared.rooms, prepared.activeId);
      if (saved) clearLocalSession();
      else reportStorageResult(false);
      finishHydration(prepared.rooms, prepared.activeId, snapshot.storageWarning || !saved, saved);
      return;
    }

    const room = createEmptyRoom();
    const saved = await saveRemoteSession(userId, [room], room.id);
    if (!saved) reportStorageResult(false);
    finishHydration([room], room.id, snapshot.storageWarning || !saved, saved);
  } catch {
    failHydration();
  }
}

export async function reloadSessionFromRemote() {
  if (!sessionUserId || !loaded) return;
  if (revision !== savedRevision) {
    reloadQueued = true;
    return;
  }

  const rev = revision;
  try {
    const remote = await loadRemoteSession(sessionUserId);
    if (!remote || revision !== rev) return;
    const next = toSnapshot(remote.rooms, remote.activeId, snapshot.storageWarning);
    rememberRemoteSession(next.rooms, next.activeId);
    if (sameSession(next, snapshot)) return;
    snapshot = next;
    savedRevision = revision;
    emit();
  } catch {
    reloadQueued = true;
  }
}

function finishHydration(
  rooms: ChatRoom[],
  activeId: string,
  storageWarning: boolean,
  saved: boolean,
) {
  const prepared = prepareRooms(rooms, activeId);
  snapshot = toSnapshot(prepared.rooms, prepared.activeId, storageWarning);
  if (saved) rememberRemoteSession(prepared.rooms, prepared.activeId);
  loaded = true;
  clientReady = true;
  revision = 0;
  savedRevision = saved ? 0 : -1;
  emit();
  notifyClients();
}

function activeRoom() {
  return snapshot.rooms.find((room) => room.id === snapshot.activeId);
}

function replaceRoom(room: ChatRoom) {
  const rooms = snapshot.rooms.map((item) => (item.id === room.id ? room : item));
  commit(rooms, room.id);
}

function commit(rooms: ChatRoom[], activeId: string) {
  revision += 1;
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

function schedulePersist() {
  if (typeof window === "undefined") return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    enqueuePersist();
  }, 200);
}

function enqueuePersist() {
  persistChain = persistChain.then(() => persistNow());
}

async function persistNow() {
  if (!sessionUserId || !loaded) return;
  const rev = revision;
  const prepared = prepareRooms(snapshot.rooms, snapshot.activeId);
  const saved = await saveRemoteSession(sessionUserId, prepared.rooms, prepared.activeId);
  reportStorageResult(saved);
  if (saved && rev === revision) savedRevision = rev;
  if (reloadQueued && revision === savedRevision) {
    reloadQueued = false;
    await reloadSessionFromRemote();
  }
}

function sameSession(left: SessionSnapshot, right: SessionSnapshot) {
  return left.activeId === right.activeId && JSON.stringify(left.rooms) === JSON.stringify(right.rooms);
}

function emit() {
  for (const listener of listeners) listener();
}

function notifyClients() {
  for (const listener of clientListeners) listener();
}
