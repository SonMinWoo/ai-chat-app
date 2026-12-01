import { getSupabase } from "@/lib/supabase/client";

let pending: Promise<string | null> | null = null;

export function ensureAnonymousUser(): Promise<string | null> {
  if (!pending) pending = signIn();
  return pending;
}

async function signIn(): Promise<string | null> {
  try {
    const supabase = getSupabase();
    if (!supabase) return null;

    const existing = await supabase.auth.getSession();
    const current = existing.data.session?.user.id;
    if (current) return current;

    const created = await supabase.auth.signInAnonymously();
    if (created.error || !created.data.user) {
      pending = null;
      return null;
    }
    return created.data.user.id;
  } catch {
    pending = null;
    return null;
  }
}
