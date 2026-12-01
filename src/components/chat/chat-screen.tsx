"use client";

import { useSyncExternalStore } from "react";
import { ChatComposer } from "@/components/chat/chat-composer";
import { ChatHeader } from "@/components/chat/chat-header";
import { ChatSidebar } from "@/components/chat/chat-sidebar";
import { MessageList } from "@/components/chat/message-list";
import { SavedToolValues } from "@/components/chat/saved-tool-values";
import { SecurityBanner } from "@/components/chat/security-banner";
import { Button } from "@/components/ui/button";
import { useChatSession } from "@/hooks/use-chat-session";
import { EMPTY_ROOM_TITLE } from "@/lib/chat/types";
import {
  getServerConnectedSessions,
  readConnectedSessions,
  subscribeConnectedSessions,
} from "@/lib/mcp/connected-sessions";

type ChatScreenProps = {
  model: string;
};

export function ChatScreen({ model }: ChatScreenProps) {
  const {
    rooms,
    activeId,
    messages,
    hydrated,
    streaming,
    error,
    storageWarning,
    send,
    stop,
    retry,
    createChat,
    selectChat,
    deleteChat,
  } = useChatSession();

  const connected = useSyncExternalStore(
    subscribeConnectedSessions,
    readConnectedSessions,
    getServerConnectedSessions,
  );
  const activeRoom = rooms.find((room) => room.id === activeId);
  const title = activeRoom?.title || EMPTY_ROOM_TITLE;
  const connectedLabel =
    connected.length > 0
      ? `MCP 도구 사용 가능 · ${connected.map((session) => session.name).join(", ")}`
      : "Inspector에서 MCP 서버를 연결하면 채팅에서 도구를 사용할 수 있습니다.";

  return (
    <div className="flex h-dvh">
      <ChatSidebar
        rooms={rooms}
        activeId={activeId}
        disabled={!hydrated}
        onCreate={createChat}
        onSelect={selectChat}
        onDelete={deleteChat}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <ChatHeader title={hydrated ? title : "채팅"} model={model} />
        <SecurityBanner />
        {storageWarning ? (
          <p
            role="status"
            className="bg-muted px-4 py-2 text-center text-xs text-muted-foreground"
          >
            이 브라우저에 대화를 저장하지 못했습니다.
          </p>
        ) : null}
        <MessageList messages={messages} hydrated={hydrated} streaming={streaming} />
        <div className="border-t">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-3">
            {error ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                <p>{error.message}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void retry()}
                  disabled={streaming || !hydrated}
                >
                  다시 시도
                </Button>
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">{connectedLabel}</p>
            <SavedToolValues />
            <ChatComposer
              disabled={!hydrated}
              streaming={streaming}
              onSend={(text) => void send(text)}
              onStop={stop}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
