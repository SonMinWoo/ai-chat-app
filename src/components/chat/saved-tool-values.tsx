"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  getServerSavedToolFields,
  readSavedToolFields,
  removeToolField,
  subscribeSavedToolFields,
} from "@/lib/mcp/saved-tool-values";

export function SavedToolValues() {
  const fields = useSyncExternalStore(
    subscribeSavedToolFields,
    readSavedToolFields,
    getServerSavedToolFields,
  );
  if (fields.length === 0) return null;

  return (
    <section className="grid gap-2" aria-label="저장된 도구 값">
      <h2 className="text-xs font-medium text-muted-foreground">저장된 도구 값</h2>
      <ul className="flex max-h-28 flex-col gap-1 overflow-y-auto">
        {fields.map((field) => (
          <li
            key={`${field.server}:${field.tool}:${field.name}`}
            className="flex items-center justify-between gap-2 rounded-lg border px-2 py-1"
          >
            <p className="min-w-0 truncate font-mono text-xs">
              <span className="text-muted-foreground">
                {field.server} · {field.tool} ·{" "}
              </span>
              {field.name}={preview(field.raw)}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => removeToolField(field.server, field.tool, field.name)}
            >
              지우기
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        채팅에서 이 도구를 호출하면 저장한 값이 들어갑니다.
      </p>
    </section>
  );
}

function preview(value: string) {
  const collapsed = value.replace(/\s+/g, " ");
  return collapsed.length > 80 ? `${collapsed.slice(0, 80)}…` : collapsed;
}
