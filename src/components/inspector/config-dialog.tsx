"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  exampleMcpConfig,
  parseMcpConfig,
  serializeMcpConfig,
} from "@/lib/inspector/config-file";
import type { ServerDraft } from "@/lib/inspector/types";

type ConfigDialogProps = {
  mode: "import" | "export";
  servers: ServerDraft[];
  onClose: () => void;
  onImport: (servers: ServerDraft[]) => void;
};

export function ConfigDialog({ mode, servers, onClose, onImport }: ConfigDialogProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const exported = serializeMcpConfig(servers);
  const [text, setText] = useState(mode === "export" ? exported : "");
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function readFile(file: File) {
    if (file.size > 1_000_000) {
      setError("1MB 이하의 JSON 파일만 가져올 수 있습니다.");
      return;
    }
    try {
      setText(await file.text());
      setFileName(file.name);
      setError(null);
    } catch {
      setError("파일을 읽지 못했습니다.");
    }
  }

  function submitImport() {
    const parsed = parseMcpConfig(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    onImport(parsed.servers);
  }

  async function copyExport() {
    try {
      await navigator.clipboard.writeText(exported);
      setCopied(true);
    } catch {
      setError("복사하지 못했습니다.");
    }
  }

  function downloadExport() {
    const blob = new Blob([exported], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "mcp.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{mode === "import" ? "설정 가져오기" : "설정 내보내기"}</DialogTitle>
          <DialogDescription>
            {mode === "import"
              ? "mcpServers JSON을 붙여 넣으면 현재 서버 목록이 이 설정으로 바뀝니다."
              : "현재 서버 목록을 mcpServers JSON으로 내보냅니다."}
          </DialogDescription>
        </DialogHeader>

        {mode === "import" ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileRef.current?.click()}
              >
                파일 선택
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setText(exampleMcpConfig);
                  setFileName("");
                  setError(null);
                }}
              >
                예시 채우기
              </Button>
              <span className="truncate text-xs text-muted-foreground">
                {fileName || "JSON 파일 또는 붙여넣기"}
              </span>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readFile(file);
                  event.target.value = "";
                }}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="mcp-config-json">MCP 설정 JSON</Label>
              <Textarea
                id="mcp-config-json"
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setError(null);
                }}
                spellCheck={false}
                className="field-sizing-fixed min-h-64 font-mono"
              />
            </div>
          </div>
        ) : (
          <Textarea
            readOnly
            value={exported}
            aria-label="내보낼 MCP 설정 JSON"
            spellCheck={false}
            className="field-sizing-fixed min-h-64 font-mono"
          />
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            닫기
          </Button>
          {mode === "import" ? (
            <Button type="button" onClick={submitImport} disabled={!text.trim()}>
              가져오기
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => void copyExport()}>
                {copied ? "복사됨" : "복사"}
              </Button>
              <Button type="button" onClick={downloadExport}>
                다운로드
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
