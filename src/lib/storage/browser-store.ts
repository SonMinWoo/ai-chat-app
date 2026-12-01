import { readEmailUser } from "@/lib/supabase/session";

let generation = 0;
let activeGeneration = -1;
let pending: Promise<void> | null = null;
let stopRemote: (() => void) | null = null;

export function startBrowserStore() {
  if (typeof window === "undefined" || pending || activeGeneration === generation) return;
  const gen = generation;
  const current = run(gen).finally(() => {
    if (pending === current) pending = null;
  });
  pending = current;
}

export async function resetBrowserStore() {
  generation += 1;
  activeGeneration = -1;
  pending = null;
  stopRemote?.();
  stopRemote = null;
  const { getSupabase } = await import("@/lib/supabase/client");
  await getSupabase()?.auth.signOut();
  const session = await import("@/lib/chat/session-storage");
  const connections = await import("@/lib/mcp/connected-sessions");
  const tools = await import("@/lib/mcp/saved-tool-values");
  session.resetSessionStore();
  connections.resetConnectionStore();
  tools.resetToolStore();
}

async function run(gen: number) {
  try {
    const user = await readEmailUser();
    if (gen !== generation) return;
    const store = await import("@/lib/storage/hydrators");
    if (!user) {
      store.failSession();
      store.failToolFields();
      store.failConnections();
      return;
    }

    await Promise.all([
      store.hydrateSession(user.id),
      store.hydrateToolFields(user.id),
      store.hydrateConnections(user.id),
    ]);
    if (gen !== generation) return;

    const { subscribeRemote } = await import("@/lib/supabase/realtime");
    const stop = subscribeRemote(user.id, {
      session: debounce(() => void store.reloadSession()),
      tools: debounce(() => void store.reloadToolFields()),
      connections: debounce(() => void store.reloadConnections()),
    });
    if (gen !== generation) {
      stop();
      return;
    }
    stopRemote = stop;
    activeGeneration = gen;
  } catch {
    if (gen !== generation) return;
    const store = await import("@/lib/storage/hydrators");
    store.failSession();
    store.failToolFields();
    store.failConnections();
  }
}

function debounce(run: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      run();
    }, 50);
  };
}
