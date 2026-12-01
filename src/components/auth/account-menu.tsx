"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { emailUserFromClaims } from "@/lib/supabase/claims";
import { getSupabase } from "@/lib/supabase/client";

export function AccountMenu() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    void supabase.auth.getClaims().then(({ data, error }) => {
      if (error || !data) return;
      const user = emailUserFromClaims(data.claims);
      if (user) setEmail(user.email);
    });
  }, []);

  async function logout() {
    if (pending) return;
    setPending(true);
    const { resetBrowserStore } = await import("@/lib/storage/browser-store");
    await resetBrowserStore();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      {email ? (
        <p className="max-w-40 truncate text-xs text-muted-foreground">
          <span className="sr-only">로그인 계정 </span>
          {email}
        </p>
      ) : null}
      <Button type="button" variant="outline" size="sm" onClick={() => void logout()} disabled={pending}>
        로그아웃
      </Button>
    </div>
  );
}
