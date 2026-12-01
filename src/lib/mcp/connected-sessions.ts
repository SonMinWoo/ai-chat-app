export type ConnectedSession = {
  id: string;
  name: string;
};

const STORAGE_KEY = "ai-chat:mcp-sessions";
const CHANGE_EVENT = "ai-chat:mcp-sessions";
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY: ConnectedSession[] = [];

let cachedRaw = "";
let cachedSessions: ConnectedSession[] = EMPTY;

export function writeConnectedSessions(sessions: ConnectedSession[]) {
  if (typeof window === "undefined") return;
  const next = sessions
    .filter((session) => SESSION_ID.test(session.id) && session.name.trim())
    .slice(0, 8)
    .map((session) => ({ id: session.id, name: session.name.trim().slice(0, 80) }));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  cachedRaw = JSON.stringify(next);
  cachedSessions = next;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function readConnectedSessions(): ConnectedSession[] {
  if (typeof window === "undefined") return EMPTY;
  const raw = localStorage.getItem(STORAGE_KEY) ?? "[]";
  if (raw === cachedRaw) return cachedSessions;
  cachedRaw = raw;
  cachedSessions = parseSessions(raw);
  return cachedSessions;
}

export function subscribeConnectedSessions(listener: () => void) {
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

export function getServerConnectedSessions(): ConnectedSession[] {
  return EMPTY;
}

function parseSessions(raw: string): ConnectedSession[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const sessions: ConnectedSession[] = [];
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) continue;
      if (!("id" in item) || !("name" in item)) continue;
      if (typeof item.id !== "string" || !SESSION_ID.test(item.id)) continue;
      if (typeof item.name !== "string" || !item.name.trim()) continue;
      sessions.push({ id: item.id, name: item.name.trim().slice(0, 80) });
      if (sessions.length === 8) break;
    }
    return sessions.length > 0 ? sessions : EMPTY;
  } catch {
    return EMPTY;
  }
}
