import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

const PUBLIC_PATHS = ["/login", "/signup", "/auth/confirm"];

export async function proxy(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const path = request.nextUrl.pathname;

  if (user && (path === "/login" || path === "/signup")) {
    return carry(response, NextResponse.redirect(new URL("/", request.url)));
  }
  if (user || isPublic(path)) return response;

  if (path.startsWith("/api/")) {
    const body = path.startsWith("/api/chat/")
      ? { code: "LOGIN", message: "로그인이 필요합니다." }
      : { message: "로그인이 필요합니다." };
    return carry(
      response,
      NextResponse.json(body, {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      }),
    );
  }

  return carry(response, NextResponse.redirect(new URL("/login", request.url)));
}

function isPublic(path: string) {
  return PUBLIC_PATHS.some((item) => path === item || path.startsWith(`${item}/`));
}

function carry(from: NextResponse, to: NextResponse) {
  for (const cookie of from.cookies.getAll()) to.cookies.set(cookie);
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = from.headers.get(header);
    if (value) to.headers.set(header, value);
  }
  return to;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
