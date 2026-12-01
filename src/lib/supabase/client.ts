import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";

let client: SupabaseClient | null | undefined;

export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;

  const env = supabaseEnv();
  if (!env) {
    client = null;
    return null;
  }

  client = createBrowserClient(env.url, env.key);
  return client;
}
