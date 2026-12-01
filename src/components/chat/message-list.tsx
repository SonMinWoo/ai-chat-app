"use client";

import { useEffect, useRef } from "react";
import { MarkdownContent } from "@/components/chat/markdown-content";
import { ToolCallCard } from "@/components/chat/tool-call-card";
import type { ChatMessage } from "@/lib/chat/types";

type MessageListProps = {
  messages: ChatMessage[];
  hydrated: boolean;
  streaming: boolean;
};

export function MessageList({ messages, hydrated, streaming }: MessageListProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollTop = scroller.scrollHeight;
  }, [messages, hydrated, streaming]);

  return (
    <div
      ref={scrollerRef}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-6">
        {!hydrated ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            대화를 불러오는 중
          </p>
        ) : messages.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            메시지를 보내 대화를 시작하세요.
          </p>
        ) : (
          <ol className="flex flex-col gap-3" aria-label="대화">
            {messages.map((message, index) => {
              const pending =
                streaming &&
                index === messages.length - 1 &&
                message.role === "assistant";

              return (
                <li
                  key={message.id}
                  className={
                    message.role === "user" ? "flex justify-end" : "flex justify-start"
                  }
                >
                  <article
                    className={
                      message.role === "user"
                        ? "max-w-[85%] rounded-2xl bg-primary px-3 py-2 text-sm leading-6 whitespace-pre-wrap break-words text-primary-foreground"
                        : "w-full rounded-2xl bg-muted px-4 py-3 text-sm text-foreground"
                    }
                    aria-busy={pending || undefined}
                  >
                    <span className="sr-only">
                      {message.role === "user" ? "나" : "AI"}
                    </span>
                    {message.role === "assistant" ? (
                      <AssistantBody message={message} pending={pending} />
                    ) : (
                      message.content
                    )}
                    {pending && message.content.length > 0 ? (
                      <span
                        className="mt-1 inline-block h-4 w-0.5 animate-pulse bg-current align-middle"
                        aria-hidden
                      />
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}

function AssistantBody({ message, pending }: { message: ChatMessage; pending: boolean }) {
  const tools = message.tools ?? [];
  const toolsRunning = tools.some((tool) => tool.status === "running");
  const waiting = pending && message.content.length === 0 && !toolsRunning;

  return (
    <div className="flex flex-col gap-3">
      {tools.map((tool) => (
        <ToolCallCard key={tool.id} call={tool} />
      ))}
      {message.content.length > 0 ? (
        <MarkdownContent content={message.content} streaming={pending} />
      ) : waiting ? (
        <span className="text-muted-foreground">응답 작성 중</span>
      ) : null}
    </div>
  );
}
