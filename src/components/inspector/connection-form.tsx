"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { InspectorServer, McpTransport, ServerDraft } from "@/lib/inspector/types";

type ConnectionFormProps = {
  server: InspectorServer;
  onChange: (patch: Partial<ServerDraft>) => void;
};

const transports: { value: McpTransport; label: string }[] = [
  { value: "stdio", label: "STDIO" },
  { value: "streamable-http", label: "Streamable HTTP" },
];

export function ConnectionForm({ server, onChange }: ConnectionFormProps) {
  return (
    <form className="grid gap-4" onSubmit={(event) => event.preventDefault()}>
      <div className="grid gap-1.5">
        <Label htmlFor="mcp-server-name">이름</Label>
        <Input
          id="mcp-server-name"
          value={server.name}
          onChange={(event) => onChange({ name: event.target.value })}
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <fieldset className="grid gap-1.5">
        <legend className="text-sm font-medium">전송 방식</legend>
        <div
          role="radiogroup"
          aria-label="전송 방식"
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
        >
          {transports.map((option) => {
            const selected = server.transport === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                className={
                  selected
                    ? "rounded-md bg-background px-2 py-1.5 text-xs font-medium shadow-sm"
                    : "rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                }
                onClick={() => onChange({ transport: option.value })}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    </form>
  );
}
