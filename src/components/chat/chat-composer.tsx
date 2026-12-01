"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { MAX_MESSAGE_LENGTH } from "@/lib/chat/types";

type ChatComposerProps = {
  disabled?: boolean;
  streaming?: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
};

export function ChatComposer({
  disabled,
  streaming,
  onSend,
  onStop,
}: ChatComposerProps) {
  const [draft, setDraft] = useState("");
  const trimmed = draft.trim();
  const canSend = !disabled && !streaming && trimmed.length > 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    setDraft("");
    onSend(trimmed);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <label htmlFor="chat-input" className="sr-only">
          메시지
        </label>
        <textarea
          id="chat-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          maxLength={MAX_MESSAGE_LENGTH}
          disabled={disabled || streaming}
          placeholder="메시지를 입력하세요"
          aria-describedby="chat-hint"
          className="max-h-40 min-h-16 w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        />
        <p id="chat-hint" className="mt-1 text-xs text-muted-foreground">
          {"/"}는 프롬프트 전용입니다.
        </p>
      </div>
      {streaming ? (
        <Button type="button" variant="outline" onClick={onStop}>
          중지
        </Button>
      ) : (
        <Button type="submit" disabled={!canSend}>
          전송
        </Button>
      )}
    </form>
  );
}
