"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSupabase } from "@/lib/supabase/client";

type AuthFormProps = {
  mode: "login" | "signup";
  confirmFailed?: boolean;
};

const MIN_PASSWORD = 6;

export function AuthForm({ mode, confirmFailed = false }: AuthFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    confirmFailed ? "이메일 확인에 실패했습니다. 다시 시도해 주세요." : null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const signup = mode === "signup";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setNotice(null);

    const address = email.trim();
    if (!address.includes("@") || password.length < MIN_PASSWORD) {
      setError("이메일과 6자 이상의 비밀번호를 입력해 주세요.");
      return;
    }

    const supabase = getSupabase();
    if (!supabase) {
      setError("로그인 설정이 완료되지 않았습니다.");
      return;
    }

    setPending(true);
    try {
      if (signup) {
        const created = await supabase.auth.signUp({
          email: address,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/confirm` },
        });
        if (created.error) {
          setError(messageFor(created.error.code));
          return;
        }
        if (!created.data.session) {
          setNotice("확인 메일을 연 뒤 로그인해 주세요.");
          return;
        }
      } else {
        const signed = await supabase.auth.signInWithPassword({ email: address, password });
        if (signed.error) {
          setError(messageFor(signed.error.code));
          return;
        }
      }
      router.push("/");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <form onSubmit={(event) => void submit(event)} className="flex w-full max-w-sm flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold">{signup ? "회원가입" : "로그인"}</h1>
          <p className="text-sm text-muted-foreground">
            {signup
              ? "가입한 뒤 이메일 확인을 마치면 채팅을 사용할 수 있습니다."
              : "로그인한 계정의 채팅방만 열립니다."}
          </p>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">이메일</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">비밀번호</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            required
            minLength={MIN_PASSWORD}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "처리 중" : signup ? "가입하기" : "로그인"}
        </Button>
        <p className="text-sm text-muted-foreground">
          {signup ? (
            <Link href="/login" className="underline-offset-4 hover:underline">
              이미 계정이 있으면 로그인
            </Link>
          ) : (
            <Link href="/signup" className="underline-offset-4 hover:underline">
              계정이 없으면 회원가입
            </Link>
          )}
        </p>
      </form>
    </main>
  );
}

function messageFor(code: string | undefined) {
  switch (code) {
    case "invalid_credentials":
      return "이메일 또는 비밀번호가 올바르지 않습니다.";
    case "email_not_confirmed":
      return "이메일 확인 후 로그인해 주세요.";
    case "user_already_exists":
      return "이미 가입된 이메일입니다. 로그인해 주세요.";
    case "weak_password":
      return "비밀번호는 6자 이상이어야 합니다.";
    case "email_address_invalid":
      return "사용할 수 없는 이메일 주소입니다.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.";
    default:
      return "요청을 처리하지 못했습니다. 입력값을 확인해 주세요.";
  }
}
