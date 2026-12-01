import { Badge } from "@/components/ui/badge";
import { CapabilityBrowser } from "@/components/inspector/capability-browser";
import { TransportFields } from "@/components/inspector/transport-fields";
import { transportLabel } from "@/lib/inspector/format";
import { SAMPLE_SERVER_IDS } from "@/lib/inspector/sample";
import type { InspectorServer, ServerCatalog, ServerDraft } from "@/lib/inspector/types";

type ServerWorkspaceProps = {
  server: InspectorServer;
  catalog: ServerCatalog;
  error: string | null;
  connecting: boolean;
  onChange: (patch: Partial<ServerDraft>) => void;
  onToggleConnection: () => void;
  onSessionLost: () => void;
};

export function ServerWorkspace({
  server,
  catalog,
  error,
  connecting,
  onChange,
  onToggleConnection,
  onSessionLost,
}: ServerWorkspaceProps) {
  const connected = server.status === "connected";

  return (
    <section className="flex min-h-80 flex-1 flex-col md:min-h-0 md:overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="min-w-0 truncate text-sm font-semibold">{server.name || "이름 없음"}</h2>
        <div className="flex shrink-0 items-center gap-2">
          {SAMPLE_SERVER_IDS.has(server.id) ? <Badge variant="secondary">샘플</Badge> : null}
          <Badge variant="outline">{transportLabel(server.transport)}</Badge>
          <Badge variant={connected ? "default" : "secondary"}>
            {connected ? "연결됨" : "연결 안 됨"}
          </Badge>
        </div>
      </div>
      <TransportFields
        server={server}
        error={error}
        connecting={connecting}
        onChange={onChange}
        onToggleConnection={onToggleConnection}
      />
      {connected ? (
        <CapabilityBrowser
          key={server.id}
          serverName={server.name}
          catalog={catalog}
          sessionId={server.sessionId ?? ""}
          onSessionLost={onSessionLost}
        />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <p className="text-sm font-medium">연결되어 있지 않습니다.</p>
          <p className="max-w-md text-sm text-muted-foreground">
            위에서 연결하면 Tools, Resources, Prompts를 조회하고 테스트할 수 있습니다.
          </p>
        </div>
      )}
    </section>
  );
}
