import type { JwtPayload } from "@supabase/supabase-js";

export type EmailUser = {
  id: string;
  email: string;
};

export function emailUserFromClaims(claims: JwtPayload | null | undefined): EmailUser | null {
  if (!claims || claims.is_anonymous) return null;
  const email = claims.email?.trim();
  if (!email) return null;
  return { id: claims.sub, email };
}
