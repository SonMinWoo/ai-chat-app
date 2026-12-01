"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { chatError, isAbortError, resolveChatError } from "@/lib/chat/errors";
import { sanitizeSegments } from "@/lib/chat/model-parts";
import { readSse } from "@/lib/chat/read-sse";
import {
  activateClientStore,
  createRoom,
  deleteRoom,
  flushSession,
  getClientSnapshot,
  getServerClientSnapshot,
  getServerSessionSnapshot,
  getSessionSnapshot,
  selectRoom,
  subscribeClient,
  subscribeSession,
  updateSessionMessages,
} from "@/lib/chat/session-storage";
import type { ChatError, ChatMessage, StreamEvent } from "@/lib/chat/types";
import { MAX_API_MESSAGES, MAX_MESSAGE_LENGTH } from "@/lib/chat/types";
import { readConnectedSessions } from "@/lib/mcp/connected-sessions";
import { readSavedToolFields } from "@/lib/mcp/saved-tool-values";

const API_PATH = "/api/chat/stream";

export function useChatSession() {
  const session = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerSessionSnapshot,
  );
  const hydrated = useSyncExternalStore(
    subscribeClient,
    getClientSnapshot,
    getServerClientSnapshot,
  );
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<ChatError | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const streamingRef = useRef(false);

  useEffect(() => {
    activateClientStore();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const flush = () => flushSession();
    flush();
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [hydrated]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const resetStream = useCallback(() => {
    generationRef.current += 1;
    streamingRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setError(null);
    updateSessionMessages((messages) => {
      const last = messages.at(-1);
      if (last?.role === "assistant" && last.content.length === 0) {
        return messages.slice(0, -1);
      }
      return messages;
    });
  }, []);

  const createChat = useCallback(() => {
    if (streamingRef.current) resetStream();
    setError(null);
    createRoom();
  }, [resetStream]);

  const selectChat = useCallback(
    (id: string) => {
      if (id === getSessionSnapshot().activeId) return;
      if (streamingRef.current) resetStream();
      setError(null);
      selectRoom(id);
    },
    [resetStream],
  );

  const deleteChat = useCallback(
    (id: string) => {
      if (id === getSessionSnapshot().activeId && streamingRef.current) {
        resetStream();
      }
      deleteRoom(id);
    },
    [resetStream],
  );

  const run = useCallback(async (history: ChatMessage[]) => {
    if (streamingRef.current) return;

    const generation = generationRef.current;
    const assistantId = crypto.randomUUID();
    const isCurrent = () => generationRef.current === generation;

    streamingRef.current = true;
    setStreaming(true);
    setError(null);
    updateSessionMessages(() => [
      ...history,
      {
        id: assistantId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
      },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(API_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: toRequestMessages(history),
          sessions: readConnectedSessions(),
          savedTools: readSavedToolFields().map(({ server, tool, name, value }) => ({
            server,
            tool,
            name,
            value,
          })),
        }),
        signal: controller.signal,
      });

      if (!isCurrent()) return;

      const contentType = response.headers.get("content-type") ?? "";
      if (
        !response.ok ||
        !response.body ||
        !contentType.includes("text/event-stream")
      ) {
        const payload: unknown = await response.json().catch(() => null);
        setError(resolveChatError(payload, response.status));
        updateSessionMessages(() => history);
        return;
      }

      let received = false;
      let failed = false;

      await readSse(response.body, (event) => {
        if (!isCurrent()) return;
        if ((event.type === "delta" && event.text) || event.type === "tool") received = true;
        if (event.type === "error") {
          failed = true;
          setError(chatError(event.code));
        }
        applyStreamEvent(assistantId, event);
      });

      if (isCurrent() && !failed && !received) {
        setError(chatError("UPSTREAM"));
        updateSessionMessages((current) => dropEmpty(current, assistantId));
      }
    } catch (caught) {
      if (!isCurrent()) return;
      if (controller.signal.aborted || isAbortError(caught)) {
        updateSessionMessages((current) => dropEmpty(current, assistantId));
        return;
      }

      setError(chatError("NETWORK"));
      updateSessionMessages((current) => dropEmpty(current, assistantId));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (isCurrent()) {
        streamingRef.current = false;
        setStreaming(false);
      }
      flushSession();
    }
  }, []);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || streamingRef.current) return;
      if (content.length > MAX_MESSAGE_LENGTH) {
        setError(chatError("BAD_REQUEST"));
        return;
      }

      const history = [
        ...getSessionSnapshot().messages,
        createMessage("user", content),
      ];
      updateSessionMessages(() => history);
      await run(history);
    },
    [run],
  );

  const retry = useCallback(async () => {
    if (streamingRef.current) return;

    const current = getSessionSnapshot().messages;
    const lastUserIndex = current.findLastIndex(
      (message) => message.role === "user",
    );
    if (lastUserIndex < 0) return;

    const history = current.slice(0, lastUserIndex + 1);
    updateSessionMessages(() => history);
    await run(history);
  }, [run]);

  return {
    rooms: session.rooms,
    activeId: session.activeId,
    messages: session.messages,
    hydrated,
    streaming,
    error,
    storageWarning: session.storageWarning,
    send,
    stop,
    retry,
    createChat,
    selectChat,
    deleteChat,
  };
}

function createMessage(role: ChatMessage["role"], content: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
  };
}

function toRequestMessages(history: ChatMessage[]) {
  return history.slice(-MAX_API_MESSAGES).map((message) => {
    const segments =
      message.role === "assistant"
        ? sanitizeSegments(message.segments)
        : undefined;

    return {
      role: message.role,
      content: message.content,
      ...(segments ? { segments } : {}),
    };
  });
}

function dropEmpty(messages: ChatMessage[], assistantId: string) {
  return messages.filter(
    (message) =>
      message.id !== assistantId ||
      message.content.length > 0 ||
      (message.tools?.length ?? 0) > 0,
  );
}

function applyStreamEvent(assistantId: string, event: StreamEvent) {
  if (event.type === "delta") {
    updateSessionMessages((current) =>
      current.map((message) =>
        message.id === assistantId
          ? { ...message, content: message.content + event.text }
          : message,
      ),
    );
    return;
  }

  if (event.type === "clear") {
    updateSessionMessages((current) =>
      current.map((message) =>
        message.id === assistantId ? { ...message, content: "" } : message,
      ),
    );
    return;
  }

  if (event.type === "tool") {
    updateSessionMessages((current) =>
      current.map((message) => {
        if (message.id !== assistantId) return message;
        const tools = message.tools ?? [];
        const index = tools.findIndex((tool) => tool.id === event.call.id);
        const next =
          index >= 0
            ? tools.map((tool, toolIndex) => (toolIndex === index ? event.call : tool))
            : [...tools, event.call];
        return { ...message, tools: next };
      }),
    );
    return;
  }

  if (event.type === "context") {
    const segments = sanitizeSegments(event.segments);
    if (!segments) return;
    updateSessionMessages((current) =>
      current.map((message) =>
        message.id === assistantId ? { ...message, segments } : message,
      ),
    );
    return;
  }

  if (event.type === "error") {
    updateSessionMessages((current) => dropEmpty(current, assistantId));
  }
}
