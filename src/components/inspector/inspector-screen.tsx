"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ConfigDialog } from "@/components/inspector/config-dialog";
import { ServerSidebar } from "@/components/inspector/server-sidebar";
import { ServerWorkspace } from "@/components/inspector/server-workspace";
import { AccountMenu } from "@/components/auth/account-menu";
import { SecurityBanner } from "@/components/chat/security-banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { getSessionSnapshot, subscribeSession } from "@/lib/chat/session-storage";
import { normalizeDraft, validateServerInput } from "@/lib/inspector/config-file";
import { closeMcpSession, McpApiError, openMcpSession } from "@/lib/inspector/mcp-api";
import { writeConnectedSessions } from "@/lib/mcp/connected-sessions";
import { startBrowserStore } from "@/lib/storage/browser-store";
import { sampleServers } from "@/lib/inspector/sample";
import { EMPTY_CATALOG, type InspectorServer, type ServerCatalog, type ServerDraft } from "@/lib/inspector/types";
import { cn } from "@/lib/utils";

type IoMode = "import" | "export";

export function InspectorScreen() {
  const [servers, setServers] = useState<InspectorServer[]>(sampleServers);
  const [catalogs, setCatalogs] = useState<Record<string, ServerCatalog>>({});
  const [selectedId, setSelectedId] = useState(sampleServers[0]?.id ?? "");
  const [formError, setFormError] = useState<string | null>(null);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [ioMode, setIoMode] = useState<IoMode | null>(null);
  const seenServers = useRef(servers);
  const storageWarning = useSyncExternalStore(
    subscribeSession,
    storageWarningSnapshot,
    serverStorageWarning,
  );

  const selected = servers.find((server) => server.id === selectedId) ?? null;

  useEffect(() => {
    startBrowserStore();
  }, []);

  useEffect(() => {
    if (seenServers.current === servers) return;
    seenServers.current = servers;
    writeConnectedSessions(
      servers.flatMap((server) =>
        server.status === "connected" && server.sessionId
          ? [{ id: server.sessionId, name: server.name }]
          : [],
      ),
    );
  }, [servers]);

  function updateSelected(patch: Partial<ServerDraft>) {
    if (!selected) return;
    setFormError(null);
    setServers((current) =>
      current.map((server) => (server.id === selected.id ? { ...server, ...patch } : server)),
    );
  }

  async function toggleConnection() {
    if (!selected || connectingId) return;
    if (selected.status === "connected") {
      const sessionId = selected.sessionId;
      setFormError(null);
      setServers((current) =>
        current.map((server) =>
          server.id === selected.id
            ? { ...server, status: "disconnected", sessionId: undefined }
            : server,
        ),
      );
      setCatalogs((current) => dropCatalog(current, selected.id));
      if (sessionId) await closeMcpSession(sessionId);
      return;
    }

    const taken = servers.filter((server) => server.id !== selected.id).map((server) => server.name);
    const normalized = normalizeDraft(selected);
    const error = validateServerInput(normalized, taken);
    if (error) {
      setFormError(error);
      return;
    }

    const targetId = selected.id;
    setFormError(null);
    setConnectingId(targetId);
    try {
      const opened = await openMcpSession(normalized);
      setServers((current) => {
        if (!current.some((server) => server.id === targetId)) {
          void closeMcpSession(opened.sessionId);
          return current;
        }
        return current.map((server) =>
          server.id === targetId
            ? { ...server, ...normalized, status: "connected", sessionId: opened.sessionId }
            : server,
        );
      });
      setCatalogs((current) => ({ ...current, [targetId]: opened.catalog }));
    } catch (caught) {
      setFormError(caught instanceof McpApiError ? caught.message : "MCP 서버에 연결하지 못했습니다.");
    } finally {
      setConnectingId(null);
    }
  }

  function addServer() {
    const name = uniqueName(
      servers.map((server) => server.name),
      "server",
    );
    const server: InspectorServer = {
      id: crypto.randomUUID(),
      name,
      transport: "stdio",
      command: "",
      args: "",
      env: "",
      url: "",
      headers: "",
      status: "disconnected",
    };
    setServers((current) => [...current, server]);
    setSelectedId(server.id);
    setFormError(null);
  }

  function deleteServer(id: string) {
    const sessionId = servers.find((server) => server.id === id)?.sessionId;
    const index = servers.findIndex((server) => server.id === id);
    const next = servers.filter((server) => server.id !== id);
    setServers(next);
    if (selectedId === id) {
      setSelectedId(next[index]?.id ?? next[index - 1]?.id ?? "");
    }
    setCatalogs((current) => dropCatalog(current, id));
    setFormError(null);
    if (sessionId) void closeMcpSession(sessionId);
  }

  function loseSession(id: string) {
    setServers((current) =>
      current.map((server) =>
        server.id === id ? { ...server, status: "disconnected", sessionId: undefined } : server,
      ),
    );
    setCatalogs((current) => dropCatalog(current, id));
    if (selectedId === id) setFormError("연결이 끊겼습니다. 다시 연결해 주세요.");
  }

  function importServers(drafts: ServerDraft[]) {
    for (const server of servers) {
      if (server.sessionId) void closeMcpSession(server.sessionId);
    }
    const next = drafts.map((draft) => ({
      ...normalizeDraft(draft),
      id: crypto.randomUUID(),
      status: "disconnected" as const,
    }));
    setServers(next);
    setCatalogs({});
    setSelectedId(next[0]?.id ?? "");
    setFormError(null);
    setIoMode(null);
  }

  return (
    <div className="flex min-h-dvh flex-col md:h-dvh">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
            <ArrowLeft />
            채팅
          </Link>
          <h1 className="truncate text-sm font-semibold">MCP Inspector</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AccountMenu />
          <Button type="button" variant="outline" size="sm" onClick={() => setIoMode("import")}>
            가져오기
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIoMode("export")}
            disabled={servers.length === 0}
          >
            내보내기
          </Button>
        </div>
      </header>
      <SecurityBanner />
      {storageWarning ? (
        <p
          role="status"
          className="bg-muted px-4 py-2 text-center text-xs text-muted-foreground"
        >
          서버에 저장하지 못했습니다.
        </p>
      ) : null}
      <div className="flex flex-1 flex-col md:min-h-0 md:flex-row md:overflow-hidden">
        <ServerSidebar
          servers={servers}
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectedId(id);
            setFormError(null);
          }}
          onAdd={addServer}
          onDelete={deleteServer}
          onChange={updateSelected}
        />
        {selected ? (
          <ServerWorkspace
            server={selected}
            catalog={catalogs[selected.id] ?? EMPTY_CATALOG}
            error={formError}
            connecting={connectingId === selected.id}
            onChange={updateSelected}
            onToggleConnection={() => void toggleConnection()}
            onSessionLost={() => loseSession(selected.id)}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm font-medium">선택된 서버가 없습니다.</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              서버를 추가하면 STDIO 또는 Streamable HTTP 연결과 Tools, Resources, Prompts 테스트
              화면이 열립니다.
            </p>
            <Button type="button" onClick={addServer}>
              서버 추가
            </Button>
          </div>
        )}
      </div>
      {ioMode ? (
        <ConfigDialog
          mode={ioMode}
          servers={servers}
          onClose={() => setIoMode(null)}
          onImport={importServers}
        />
      ) : null}
    </div>
  );
}

function serverStorageWarning() {
  return false;
}

function storageWarningSnapshot() {
  return getSessionSnapshot().storageWarning;
}

function uniqueName(names: string[], base: string): string {
  if (!names.includes(base)) return base;
  let index = 2;
  while (names.includes(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

function dropCatalog(
  catalogs: Record<string, ServerCatalog>,
  id: string,
): Record<string, ServerCatalog> {
  if (!(id in catalogs)) return catalogs;
  const next = { ...catalogs };
  delete next[id];
  return next;
}
