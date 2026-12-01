"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChatRoom } from "@/lib/chat/types";
import { cn } from "@/lib/utils";

type ChatSidebarProps = {
  rooms: ChatRoom[];
  activeId: string;
  disabled?: boolean;
  onCreate: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
};

export function ChatSidebar({
  rooms,
  activeId,
  disabled,
  onCreate,
  onSelect,
  onDelete,
}: ChatSidebarProps) {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r bg-muted/30">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-3">
        <h2 className="text-sm font-semibold">채팅</h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onCreate}
          disabled={disabled}
        >
          <Plus />
          새 채팅
        </Button>
      </div>
      <nav aria-label="채팅 목록" className="min-h-0 flex-1 overflow-y-auto p-2">
        {rooms.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            {disabled ? "불러오는 중" : "채팅방이 없습니다."}
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {rooms.map((room) => {
              const selected = room.id === activeId;
              const confirming = pendingDeleteId === room.id;
              return (
                <li key={room.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    className={cn(
                      "min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-left text-sm",
                      selected ? "bg-background font-medium shadow-sm" : "hover:bg-background/70",
                    )}
                    aria-current={selected ? "page" : undefined}
                    title={room.title}
                    onClick={() => onSelect(room.id)}
                    disabled={disabled}
                  >
                    {room.title}
                  </button>
                  {confirming ? (
                    <div className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        size="xs"
                        variant="destructive"
                        onClick={() => {
                          setPendingDeleteId(null);
                          onDelete(room.id);
                        }}
                      >
                        삭제
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setPendingDeleteId(null)}
                      >
                        취소
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`${room.title} 삭제`}
                      onClick={() => setPendingDeleteId(room.id)}
                      disabled={disabled}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </aside>
  );
}
