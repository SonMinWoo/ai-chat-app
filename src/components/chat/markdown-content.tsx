"use client";

import { isValidElement, memo, useState, type ComponentProps, type JSX, type ReactNode } from "react";
import Markdown, { type ExtraProps } from "react-markdown";
import remarkCjkFriendly from "remark-cjk-friendly/parseOnly";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { toPlainMath } from "@/lib/chat/plain-math";
import { prepareStreamingMarkdown } from "@/lib/chat/streaming-markdown";
import { cn } from "@/lib/utils";

type MarkdownContentProps = {
  content: string;
  streaming?: boolean;
};

type TagProps<Tag extends keyof JSX.IntrinsicElements> = ComponentProps<Tag> &
  ExtraProps;

export const MarkdownContent = memo(function MarkdownContent({
  content,
  streaming = false,
}: MarkdownContentProps) {
  const source = toPlainMath(prepareStreamingMarkdown(content, streaming));

  return (
    <div className="break-words">
      <Markdown
        remarkPlugins={[remarkGfm, remarkCjkFriendly]}
        components={components}
      >
        {source}
      </Markdown>
    </div>
  );
});

function elementProps<T extends ExtraProps & { className?: string }>(
  props: T,
  className: string,
) {
  const { node, className: extra, ...rest } = props;
  void node;
  return { ...rest, className: cn(className, extra) };
}

const components = {
  h1: (props: TagProps<"h1">) => (
    <h2 {...elementProps(props, "mt-4 mb-2 text-base font-semibold first:mt-0")} />
  ),
  h2: (props: TagProps<"h2">) => (
    <h2 {...elementProps(props, "mt-4 mb-2 text-base font-semibold first:mt-0")} />
  ),
  h3: (props: TagProps<"h3">) => (
    <h3 {...elementProps(props, "mt-3 mb-1.5 text-sm font-semibold first:mt-0")} />
  ),
  h4: (props: TagProps<"h4">) => (
    <h4 {...elementProps(props, "mt-3 mb-1 text-sm font-semibold first:mt-0")} />
  ),
  h5: (props: TagProps<"h5">) => (
    <h5 {...elementProps(props, "mt-2 mb-1 text-sm font-medium first:mt-0")} />
  ),
  h6: (props: TagProps<"h6">) => (
    <h6 {...elementProps(props, "mt-2 mb-1 text-sm font-medium first:mt-0")} />
  ),
  p: (props: TagProps<"p">) => (
    <p {...elementProps(props, "my-2 leading-6 first:mt-0 last:mb-0")} />
  ),
  ul: (props: TagProps<"ul">) => (
    <ul
      {...elementProps(props, "my-2 list-disc space-y-1 pl-5 first:mt-0 last:mb-0")}
    />
  ),
  ol: (props: TagProps<"ol">) => (
    <ol
      {...elementProps(
        props,
        "my-2 list-decimal space-y-1 pl-5 first:mt-0 last:mb-0",
      )}
    />
  ),
  li: (props: TagProps<"li">) => <li {...elementProps(props, "leading-6")} />,
  strong: (props: TagProps<"strong">) => (
    <strong {...elementProps(props, "font-semibold")} />
  ),
  blockquote: (props: TagProps<"blockquote">) => (
    <blockquote
      {...elementProps(props, "my-2 border-l-2 border-border pl-3 text-muted-foreground")}
    />
  ),
  hr: (props: TagProps<"hr">) => (
    <hr {...elementProps(props, "my-3 border-border")} />
  ),
  pre: (props: TagProps<"pre">) => <CodeBlock {...props} />,
  code: (props: TagProps<"code">) => (
    <code
      {...elementProps(
        props,
        "rounded bg-background/80 px-1 py-0.5 font-mono text-[0.85em]",
      )}
    />
  ),
  table: (props: TagProps<"table">) => (
    <div className="my-2 overflow-x-auto">
      <table {...elementProps(props, "w-full border-collapse text-left text-xs")} />
    </div>
  ),
  th: (props: TagProps<"th">) => (
    <th {...elementProps(props, "border-b border-border px-2 py-1 font-medium")} />
  ),
  td: (props: TagProps<"td">) => (
    <td {...elementProps(props, "border-b border-border px-2 py-1 align-top")} />
  ),
  a: ({ node, href, children, className, ...props }: TagProps<"a">) => {
    void node;
    return (
      <a
        {...props}
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className={cn("font-medium underline underline-offset-2", className)}
      >
        {children}
      </a>
    );
  },
  img: ({ node, alt, className, ...props }: TagProps<"img">) => {
    void node;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        {...props}
        alt={alt ?? ""}
        className={cn("my-2 max-w-full rounded-lg", className)}
      />
    );
  },
  input: (props: TagProps<"input">) => (
    <input {...elementProps(props, "mr-2 align-middle")} />
  ),
};

function CodeBlock({ node, children, ...props }: TagProps<"pre">) {
  void node;
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const text = nodeToText(children).replace(/\n$/, "");
  const language = codeLanguage(children);
  const label = copyFailed ? "복사 실패" : copied ? "복사됨" : "복사";

  async function copy() {
    const ok = await copyText(text);
    setCopyFailed(!ok);
    setCopied(ok);
    window.setTimeout(() => {
      setCopied(false);
      setCopyFailed(false);
    }, 1500);
  }

  return (
    <div className="my-2 overflow-hidden rounded-lg bg-background">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <span className="text-xs text-muted-foreground">{language || "코드"}</span>
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={() => void copy()}
          aria-label={language ? `${language} 코드 복사` : "코드 복사"}
        >
          {label}
        </Button>
      </div>
      <pre
        {...props}
        className={cn(
          "overflow-x-auto p-3 text-xs leading-5 [&_code]:bg-transparent [&_code]:p-0",
          props.className,
        )}
      >
        {children}
      </pre>
    </div>
  );
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    } catch {
      return false;
    }
  }
}

function codeLanguage(node: ReactNode): string {
  if (Array.isArray(node)) {
    for (const child of node) {
      const language = codeLanguage(child);
      if (language) return language;
    }
    return "";
  }

  if (!isValidElement<{ className?: string; children?: ReactNode }>(node)) {
    return "";
  }

  const match = /language-([\w-]+)/.exec(node.props.className ?? "");
  if (match?.[1]) return match[1];
  return codeLanguage(node.props.children);
}

function nodeToText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeToText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return nodeToText(node.props.children);
  }
  return "";
}
