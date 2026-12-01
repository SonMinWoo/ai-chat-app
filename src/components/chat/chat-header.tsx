"use client";

import Link from "next/link";
import { AccountMenu } from "@/components/auth/account-menu";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ChatHeaderProps = {
  title: string;
  model: string;
};

export function ChatHeader({ title, model }: ChatHeaderProps) {
  return (
    <header className="border-b">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h1 className="min-w-0 truncate text-sm font-semibold">{title}</h1>
        <div className="flex shrink-0 items-center gap-2">
          <AccountMenu />
          <Link
            href="/inspector"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Inspector
          </Link>
          <p className="text-xs text-muted-foreground">
            <span className="sr-only">현재 모델 </span>
            {model || "미설정"}
          </p>
        </div>
      </div>
    </header>
  );
}
