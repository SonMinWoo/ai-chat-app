"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import type { ToolCall } from "@/lib/chat/types";
import {
  getServerSavedToolFields,
  rawFromValue,
  readSavedToolFields,
  removeToolField,
  saveToolField,
  subscribeSavedToolFields,
} from "@/lib/mcp/saved-tool-values";
import { cn } from "@/lib/utils";

const STATUS_LABEL = {
  running: "실행 중",
  done: "완료",
  error: "실패",
} as const;

export function ToolCallCard({ call }: { call: ToolCall }) {
  const argumentsText = JSON.stringify(call.arguments, null, 2);
  const saved = useSyncExternalStore(
    subscribeSavedToolFields,
    readSavedToolFields,
    getServerSavedToolFields,
  );
  const entries = Object.entries(call.arguments);

  return (
    <section className="rounded-xl border bg-background p-3" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium">도구 · {call.name}</h3>
          {call.server ? <p className="text-xs text-muted-foreground">{call.server}</p> : null}
        </div>
        <p
          className={cn(
            "shrink-0 text-xs",
            call.status === "error" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {STATUS_LABEL[call.status]}
        </p>
      </div>
      <h4 className="mt-3 text-xs font-medium text-muted-foreground">매개변수</h4>
      <pre className="mt-1 max-h-40 overflow-auto font-mono text-xs whitespace-pre-wrap break-all">
        {argumentsText}
      </pre>
      {call.server && entries.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {entries.map(([name, value]) => {
            const stored = saved.find(
              (field) => field.server === call.server && field.tool === call.name && field.name === name,
            );
            const raw = rawFromValue(value);
            const same = stored?.raw === raw;
            return (
              <span key={name} className="inline-flex gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={!raw || Boolean(stored && same)}
                  onClick={() =>
                    saveToolField({
                      server: call.server,
                      tool: call.name,
                      name,
                      raw,
                      value,
                    })
                  }
                >
                  {stored && same ? `${name} 저장됨` : stored ? `${name} 갱신` : `${name} 저장`}
                </Button>
                {stored ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => removeToolField(call.server, call.name, name)}
                  >
                    지우기
                  </Button>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
      {call.status !== "running" ? (
        <>
          <h4 className="mt-3 text-xs font-medium text-muted-foreground">결과</h4>
          {call.images && call.images.length > 0 ? (
            <div className="mt-2 flex flex-col gap-2">
              {call.images.map((image, index) => (
                <figure key={`${image.mimeType}-${index}`} className="overflow-hidden rounded-lg border">
                  {/* MCP image bytes are a data URL, so the Next image optimizer cannot fetch them. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.src}
                    alt={`${call.name} 결과 이미지 ${index + 1}`}
                    className="max-h-80 w-full object-contain"
                  />
                </figure>
              ))}
            </div>
          ) : null}
          {call.resultText ? (
            <pre
              className={cn(
                "mt-1 max-h-48 overflow-auto font-mono text-xs whitespace-pre-wrap break-all",
                call.status === "error" && "text-destructive",
              )}
            >
              {call.resultText}
            </pre>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
