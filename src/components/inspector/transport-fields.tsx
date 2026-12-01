"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { InspectorServer, ServerDraft } from "@/lib/inspector/types";

type TransportFieldsProps = {
  server: InspectorServer;
  error: string | null;
  connecting: boolean;
  onChange: (patch: Partial<ServerDraft>) => void;
  onToggleConnection: () => void;
};

export function TransportFields({
  server,
  error,
  connecting,
  onChange,
  onToggleConnection,
}: TransportFieldsProps) {
  const connected = server.status === "connected";

  return (
    <form
      className="grid gap-3 border-b px-4 py-3"
      aria-label="연결 입력"
      onSubmit={(event) => {
        event.preventDefault();
        onToggleConnection();
      }}
    >
      {server.transport === "stdio" ? (
        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor="mcp-server-command">명령</Label>
            <Input
              id="mcp-server-command"
              value={server.command}
              onChange={(event) => onChange({ command: event.target.value })}
              placeholder="npx"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="mcp-server-args">인자</Label>
            <Textarea
              id="mcp-server-args"
              value={server.args}
              onChange={(event) => onChange({ args: event.target.value })}
              placeholder={"-y\n@modelcontextprotocol/server-filesystem\n/tmp"}
              spellCheck={false}
              className="field-sizing-fixed min-h-20 font-mono"
            />
            <p className="text-xs text-muted-foreground">한 줄에 인자 하나</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="mcp-server-env">환경 변수</Label>
            <Textarea
              id="mcp-server-env"
              value={server.env}
              onChange={(event) => onChange({ env: event.target.value })}
              placeholder="KEY=value"
              spellCheck={false}
              className="field-sizing-fixed min-h-20 font-mono"
            />
            <p className="text-xs text-muted-foreground">한 줄에 Key=Value</p>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="mcp-server-url">URL</Label>
            <Input
              id="mcp-server-url"
              type="url"
              value={server.url}
              onChange={(event) => onChange({ url: event.target.value })}
              placeholder="http://127.0.0.1:3001/mcp"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="mcp-server-headers">헤더</Label>
            <Textarea
              id="mcp-server-headers"
              value={server.headers}
              onChange={(event) => onChange({ headers: event.target.value })}
              placeholder="Authorization=Bearer token"
              spellCheck={false}
              className="field-sizing-fixed min-h-20 font-mono"
            />
            <p className="text-xs text-muted-foreground">한 줄에 Key=Value</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {error ? (
          <p role="alert" className="mr-auto text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="sm" variant={connected ? "outline" : "default"} disabled={connecting}>
          {connecting ? "연결 중" : connected ? "연결 해제" : "연결"}
        </Button>
      </div>
    </form>
  );
}
