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
let epoch = 0;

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
  if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY);
  sessions = queued ?? EMPTY;
  queued = null;
  ready = true;
  userId = null;
  emit();
}

export function resetConnectionStore() {
  epoch += 1;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY);
  sessions = EMPTY;
  queued = null;
  ready = false;
  dirty = false;
  inFlight = false;
  reloadQueued = false;
  userId = null;
  emit();
}

export async function hydrateConnections(id: string) {
  if (ready) return;
  const gen = epoch;
  userId = id;
  try {
    localStorage.removeItem(STORAGE_KEY);
    const remote = await loadConnections(id);
    if (gen !== epoch) return;
    const hadQueue = queued !== null;
    let next = remote;
    if (hadQueue && queued) {
      next = queued;
      queued = null;
    }

    sessions = next;
    ready = true;
    emit();
    if (hadQueue) {
      dirty = true;
      enqueuePersist();
    }
  } catch {
    if (gen === epoch) failConnectionHydration();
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
  const gen = epoch;
  if (!userId) {
    reportStorageResult(false);
    return;
  }
  const id = userId;
  inFlight = true;
  const saved = await saveConnections(id, sessions);
  inFlight = false;
  if (gen !== epoch) return;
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

function sanitize(input: ConnectedSession[]) {
  return input
    .filter((session) => SESSION_ID.test(session.id) && session.name.trim())
    .slice(0, 8)
    .map((session) => ({ id: session.id, name: session.name.trim().slice(0, 80) }));
}

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
