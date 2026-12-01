import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get("next"));
  const response = NextResponse.redirect(new URL(next, request.url));
  const env = supabaseEnv();
  if (!env) return NextResponse.redirect(new URL("/login?error=confirm", request.url));

  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  const code = url.searchParams.get("code");
  if (code) {
    const exchanged = await supabase.auth.exchangeCodeForSession(code);
    if (!exchanged.error) return response;
  }

  const tokenHash = url.searchParams.get("token_hash");
  const type = otpType(url.searchParams.get("type"));
  if (tokenHash && type) {
    const verified = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!verified.error) return response;
  }

  return NextResponse.redirect(new URL("/login?error=confirm", request.url));
}

function safeNext(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

function otpType(value: string | null): EmailOtpType | null {
  if (
    value === "signup" ||
    value === "invite" ||
    value === "magiclink" ||
    value === "recovery" ||
    value === "email_change" ||
    value === "email"
  ) {
    return value;
  }
  return null;
}
