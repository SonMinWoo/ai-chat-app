"use client";

import { useSearchParams } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";

export function LoginForm() {
  const params = useSearchParams();
  return <AuthForm mode="login" confirmFailed={params.get("error") === "confirm"} />;
}
