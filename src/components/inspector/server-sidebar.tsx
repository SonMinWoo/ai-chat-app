"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ConnectionForm } from "@/components/inspector/connection-form";
import { Button } from "@/components/ui/button";
import { transportLabel } from "@/lib/inspector/format";
import { SAMPLE_SERVER_IDS } from "@/lib/inspector/sample";
import type { InspectorServer, ServerDraft } from "@/lib/inspector/types";
import { cn } from "@/lib/utils";

type ServerSidebarProps = {
  servers: InspectorServer[];
  selectedId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
  onChange: (patch: Partial<ServerDraft>) => void;
};

export function ServerSidebar({
  servers,
  selectedId,
  onSelect,
  onAdd,
  onDelete,
  onChange,
}: ServerSidebarProps) {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const selected = servers.find((server) => server.id === selectedId) ?? null;

  return (
    <aside className="flex w-full flex-col border-b bg-muted/30 md:w-64 md:shrink-0 md:overflow-hidden md:border-r md:border-b-0 md:min-h-0">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-3">
        <h2 className="text-sm font-semibold">서버</h2>
        <Button type="button" size="sm" variant="outline" onClick={onAdd}>
          <Plus />
          추가
        </Button>
      </div>
      <nav aria-label="MCP 서버" className="max-h-48 overflow-y-auto p-2 md:max-h-none md:min-h-0 md:flex-1">
        {servers.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            추가한 서버가 없습니다.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {servers.map((server) => {
              const current = server.id === selectedId;
              const confirming = pendingDeleteId === server.id;
              return (
                <li key={server.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    className={cn(
                      "min-w-0 flex-1 rounded-lg px-2 py-2 text-left",
                      current ? "bg-background shadow-sm" : "hover:bg-background/70",
                    )}
                    aria-current={current ? "true" : undefined}
                    onClick={() => onSelect(server.id)}
                  >
                    <span className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          server.status === "connected"
                            ? "bg-foreground"
                            : "bg-muted-foreground/40",
                        )}
                        aria-hidden
                      />
                      <span className="truncate text-sm font-medium">{server.name}</span>
                      {SAMPLE_SERVER_IDS.has(server.id) ? (
                        <span className="shrink-0 text-[10px] text-muted-foreground">샘플</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate pl-3 text-xs text-muted-foreground">
                      {transportLabel(server.transport)} ·{" "}
                      {server.status === "connected" ? "연결됨" : "연결 안 됨"}
                    </span>
                  </button>
                  {confirming ? (
                    <div className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        size="xs"
                        variant="destructive"
                        onClick={() => {
                          setPendingDeleteId(null);
                          onDelete(server.id);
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
                      aria-label={`${server.name} 삭제`}
                      onClick={() => setPendingDeleteId(server.id)}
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
      {selected ? (
        <div className="border-t p-3">
          <ConnectionForm server={selected} onChange={onChange} />
        </div>
      ) : null}
    </aside>
  );
}
