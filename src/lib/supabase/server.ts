import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "@/lib/supabase/env";

export async function createServerSupabase() {
  const env = supabaseEnv();
  if (!env) return null;

  const cookieStore = await cookies();
  return createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          applyCookies(cookieStore, cookiesToSet);
        } catch {
          // Server Components cannot write cookies. The proxy refreshes them.
        }
      },
    },
  });
}

function applyCookies(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  cookiesToSet: Parameters<SetAllCookies>[0],
) {
  for (const { name, value, options } of cookiesToSet) {
    cookieStore.set(name, value, options);
  }
}
