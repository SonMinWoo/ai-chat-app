import { emailUserFromClaims, type EmailUser } from "@/lib/supabase/claims";
import { createServerSupabase } from "@/lib/supabase/server";

export async function requireEmailUser(): Promise<EmailUser | null> {
  const supabase = await createServerSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  return emailUserFromClaims(data.claims);
}
