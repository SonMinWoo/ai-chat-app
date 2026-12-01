import { ensureAnonymousUser } from "@/lib/supabase/session";

let started = false;

export function startBrowserStore() {
  if (started || typeof window === "undefined") return;
  started = true;
  void run();
}

async function run() {
  try {
    const userId = await ensureAnonymousUser();
    const store = await import("@/lib/storage/hydrators");
    if (!userId) {
      store.failSession();
      store.failToolFields();
      store.failConnections();
      return;
    }

    await Promise.all([
      store.hydrateSession(userId),
      store.hydrateToolFields(userId),
      store.hydrateConnections(userId),
    ]);

    const { subscribeRemote } = await import("@/lib/supabase/realtime");
    subscribeRemote(userId, {
      session: debounce(() => void store.reloadSession()),
      tools: debounce(() => void store.reloadToolFields()),
      connections: debounce(() => void store.reloadConnections()),
    });
  } catch {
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
