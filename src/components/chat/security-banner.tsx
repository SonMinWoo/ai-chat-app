import { ShieldAlert } from "lucide-react";

export function SecurityBanner() {
  return (
    <div
      role="note"
      className="flex items-center justify-center gap-2 border-b bg-muted/70 px-4 py-2 text-xs text-muted-foreground"
    >
      <ShieldAlert className="size-3.5 shrink-0" aria-hidden />
      <p>공용/공유PC에서 민감정보 저장 주의</p>
    </div>
  );
}
