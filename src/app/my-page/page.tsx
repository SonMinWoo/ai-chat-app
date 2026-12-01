import Link from "next/link";
import { AccountMenu } from "@/components/auth/account-menu";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function MyPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 py-8">
      <h1 className="text-lg font-semibold">내 계정</h1>
      <AccountMenu />
      <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit")}>
        채팅으로
      </Link>
    </main>
  );
}
