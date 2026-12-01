import { reportStorageResult } from "@/lib/chat/session-storage";
import { loadConnections, saveConnections } from "@/lib/mcp/connections-db";

export type ConnectedSession = {
  id: string;
  name: string;
};

const STORAGE_KEY = "ai-chat:mcp-sessions";
const CHANGE_EVENT = "ai-chat:mcp-sessions";
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY: ConnectedSession[] = [];

let sessions: ConnectedSession[] = EMPTY;
let queued: ConnectedSession[] | null = null;
let ready = false;
let dirty = false;
let inFlight = false;
let reloadQueued = false;
let userId: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistChain: Promise<void> = Promise.resolve();

export function writeConnectedSessions(nextSessions: ConnectedSession[]) {
  const next = sanitize(nextSessions);
  sessions = next;
  emit();
  if (!ready) {
    queued = next;
    return;
  }
  dirty = true;
  schedulePersist();
}

export function readConnectedSessions(): ConnectedSession[] {
  return sessions;
}

export function subscribeConnectedSessions(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

export function getServerConnectedSessions(): ConnectedSession[] {
  return EMPTY;
}

export function failConnectionHydration() {
  if (ready) return;
  sessions = queued ?? readLocalSessions();
  queued = null;
  ready = true;
  emit();
}

export async function hydrateConnections(id: string) {
  if (ready) return;
  userId = id;
  try {
    const local = readLocalSessions();
    const remote = await loadConnections(id);
    const hadQueue = queued !== null;
    let next = remote;
    if (hadQueue && queued) {
      next = queued;
      queued = null;
    } else if (remote.length === 0 && local.length > 0) {
      const saved = await saveConnections(id, local);
      if (saved) localStorage.removeItem(STORAGE_KEY);
      else reportStorageResult(false);
      next = local;
    }

    sessions = next;
    ready = true;
    emit();
    if (hadQueue) {
      dirty = true;
      enqueuePersist();
    }
  } catch {
    failConnectionHydration();
  }
}

export async function reloadConnections() {
  if (!ready || !userId || dirty || inFlight || persistTimer) {
    reloadQueued = true;
    return;
  }

  try {
    const remote = await loadConnections(userId);
    if (dirty || inFlight || persistTimer) {
      reloadQueued = true;
      return;
    }
    if (JSON.stringify(remote) === JSON.stringify(sessions)) return;
    sessions = remote;
    emit();
  } catch {
    reloadQueued = true;
  }
}

function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    enqueuePersist();
  }, 200);
}

function enqueuePersist() {
  persistChain = persistChain.then(() => persistSessions());
}

async function persistSessions() {
  if (!userId) {
    reportStorageResult(false);
    return;
  }
  inFlight = true;
  const saved = await saveConnections(userId, sessions);
  inFlight = false;
  if (saved) {
    dirty = false;
    localStorage.removeItem(STORAGE_KEY);
  }
  reportStorageResult(saved);
  if (reloadQueued && !dirty && !persistTimer && !inFlight) {
    reloadQueued = false;
    await reloadConnections();
  }
}

function readLocalSessions() {
  if (typeof window === "undefined") return EMPTY;
  return parseSessions(localStorage.getItem(STORAGE_KEY) ?? "[]");
}

function sanitize(input: ConnectedSession[]) {
  return input
    .filter((session) => SESSION_ID.test(session.id) && session.name.trim())
    .slice(0, 8)
    .map((session) => ({ id: session.id, name: session.name.trim().slice(0, 80) }));
}

function parseSessions(raw: string): ConnectedSession[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const next: ConnectedSession[] = [];
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) continue;
      if (!("id" in item) || !("name" in item)) continue;
      if (typeof item.id !== "string" || !SESSION_ID.test(item.id)) continue;
      if (typeof item.name !== "string" || !item.name.trim()) continue;
      next.push({ id: item.id, name: item.name.trim().slice(0, 80) });
      if (next.length === 8) break;
    }
    return next.length > 0 ? next : EMPTY;
  } catch {
    return EMPTY;
  }
}

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
