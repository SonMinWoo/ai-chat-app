import { emailUserFromClaims, type EmailUser } from "@/lib/supabase/claims";
import { getSupabase } from "@/lib/supabase/client";

export async function readEmailUser(): Promise<EmailUser | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  return emailUserFromClaims(data.claims);
}
