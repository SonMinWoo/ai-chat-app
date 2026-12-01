"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { invokeMcp, McpApiError, type McpInvokeBody } from "@/lib/inspector/mcp-api";
import { presentResponse } from "@/lib/inspector/response-media";
import type {
  InspectorPrompt,
  InspectorResource,
  InspectorTool,
  ToolField,
} from "@/lib/inspector/types";
import {
  getServerSavedToolFields,
  readSavedToolFields,
  removeToolField,
  saveToolField,
  subscribeSavedToolFields,
} from "@/lib/mcp/saved-tool-values";
import { cn } from "@/lib/utils";

export type CapabilityTarget =
  | { kind: "tool"; item: InspectorTool }
  | { kind: "resource"; item: InspectorResource }
  | { kind: "prompt"; item: InspectorPrompt };

type CapabilityTesterProps = {
  serverName: string;
  sessionId: string;
  onSessionLost: () => void;
  target: CapabilityTarget;
};

type TestResult = {
  request: string;
  response: unknown;
  isError: boolean;
};

export function CapabilityTester({
  serverName,
  sessionId,
  onSessionLost,
  target,
}: CapabilityTesterProps) {
  const fields = target.kind === "resource" ? [] : target.item.fields;
  const toolName = target.kind === "tool" ? target.item.name : "";
  const saved = useSyncExternalStore(
    subscribeSavedToolFields,
    readSavedToolFields,
    getServerSavedToolFields,
  );
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const values = fieldValues(fields, saved, serverName, toolName, edits);

  function updateValue(name: string, value: string) {
    setEdits((current) => ({ ...current, [name]: value }));
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  function saveField(field: ToolField) {
    if (!toolName) return;
    const parsed = parseFields([field], values);
    const message = parsed.errors[field.name] ?? (field.name in parsed.values ? "" : "값을 입력하세요.");
    if (message) {
      setErrors((current) => ({ ...current, [field.name]: message }));
      return;
    }
    const savedField = saveToolField({
      server: serverName,
      tool: toolName,
      name: field.name,
      raw: values[field.name] ?? "",
      value: parsed.values[field.name],
    });
    if (!savedField) {
      setErrors((current) => ({ ...current, [field.name]: "값이 너무 커서 저장할 수 없습니다." }));
    }
  }

  async function run() {
    const parsed = parseFields(fields, values);
    setErrors(parsed.errors);
    if (parsed.errors && Object.keys(parsed.errors).length > 0) {
      setResult(null);
      return;
    }
    if (!sessionId) {
      onSessionLost();
      return;
    }

    const body = buildInvoke(target, parsed.values);
    setPending(true);
    setResult({
      request: JSON.stringify(body, null, 2),
      response: "",
      isError: false,
    });
    try {
      const response = await invokeMcp(sessionId, body);
      setResult({
        request: JSON.stringify(body, null, 2),
        response,
        isError: isToolError(response),
      });
    } catch (caught) {
      const message = caught instanceof McpApiError ? caught.message : "MCP 요청에 실패했습니다.";
      if (caught instanceof McpApiError && caught.status === 404) onSessionLost();
      setResult({
        request: JSON.stringify(body, null, 2),
        response: message,
        isError: true,
      });
    } finally {
      setPending(false);
    }
  }

  const title = target.item.name;
  const description = target.item.description;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        {target.kind === "resource" ? (
          <p className="font-mono text-xs break-all text-muted-foreground">
            {target.item.uri}
            {target.item.mimeType ? (
              <>
                <span className="mx-1">·</span>
                {target.item.mimeType}
              </>
            ) : null}
          </p>
        ) : null}
      </div>

      {fields.length > 0 ? (
        <div className="grid gap-3">
          {fields.map((field) => {
            const stored = toolName
              ? saved.find(
                  (item) =>
                    item.server === serverName && item.tool === toolName && item.name === field.name,
                )
              : undefined;
            return (
              <FieldControl
                key={field.name}
                field={field}
                value={values[field.name] ?? ""}
                error={errors[field.name] ?? null}
                saved={Boolean(stored)}
                dirty={!stored || stored.raw !== (values[field.name] ?? "")}
                onChange={(value) => updateValue(field.name, value)}
                onSave={toolName ? () => saveField(field) : undefined}
                onClear={
                  toolName
                    ? () => {
                        setEdits((current) => ({
                          ...current,
                          [field.name]: values[field.name] ?? "",
                        }));
                        removeToolField(serverName, toolName, field.name);
                      }
                    : undefined
                }
              />
            );
          })}
        </div>
      ) : null}
      {toolName && saved.some((item) => item.server === serverName && item.tool === toolName) ? (
        <p className="text-xs text-muted-foreground">
          저장한 값은 이 화면과 채팅의 도구 호출에 들어갑니다.
        </p>
      ) : null}

      <div>
        <Button type="button" onClick={() => void run()} disabled={pending}>
          {pending ? "실행 중" : actionLabel(target.kind)}
        </Button>
      </div>

      {result ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <section className="min-w-0" aria-live="polite">
            <h4 className="text-xs font-medium text-muted-foreground">요청</h4>
            <pre className="mt-1 max-h-72 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all">
              {result.request}
            </pre>
          </section>
          <section className="min-w-0">
            <h4 className="text-xs font-medium text-muted-foreground">응답</h4>
            <ResponseBody value={result.response} isError={result.isError} pending={pending} />
          </section>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed px-3 py-6 text-sm text-muted-foreground">
          테스트하면 요청과 응답이 여기에 표시됩니다.
        </p>
      )}
    </div>
  );
}

function ResponseBody({
  value,
  isError,
  pending,
}: {
  value: unknown;
  isError: boolean;
  pending: boolean;
}) {
  const presented = typeof value === "object" && value !== null ? presentResponse(value) : null;
  const text =
    presented?.text ??
    (typeof value === "string" && value ? value : pending ? "응답을 기다리는 중" : "");

  return (
    <div className="mt-1 flex min-w-0 flex-col gap-2">
      {presented && presented.images.length > 0 ? (
        <div className="flex flex-col gap-2">
          {presented.images.map((image, index) => (
            <figure key={`${image.mimeType}-${index}`} className="overflow-hidden rounded-lg border bg-background">
              {/* MCP image bytes are a data URL, so the Next image optimizer cannot fetch them. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.src}
                alt={`생성된 이미지 ${index + 1}`}
                className="max-h-96 w-full object-contain"
              />
            </figure>
          ))}
        </div>
      ) : null}
      <pre
        className={cn(
          "max-h-72 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all",
          isError && "text-destructive",
        )}
      >
        {text}
      </pre>
    </div>
  );
}

function FieldControl({
  field,
  value,
  error,
  saved,
  dirty,
  onChange,
  onSave,
  onClear,
}: {
  field: ToolField;
  value: string;
  error: string | null;
  saved: boolean;
  dirty: boolean;
  onChange: (value: string) => void;
  onSave?: () => void;
  onClear?: () => void;
}) {
  const id = `mcp-field-${field.name}`;
  if (field.type === "boolean") {
    return (
      <div className="grid gap-1">
        <div className="flex items-start justify-between gap-2">
          <label htmlFor={id} className="flex items-start gap-2 text-sm">
            <input
              id={id}
              type="checkbox"
              className="mt-0.5 size-4 accent-foreground"
              checked={value === "true"}
              onChange={(event) => onChange(event.target.checked ? "true" : "false")}
            />
            <span>
              <span className="font-medium">{field.name}</span>
              {field.description ? (
                <span className="mt-0.5 block text-xs text-muted-foreground">{field.description}</span>
              ) : null}
            </span>
          </label>
          <SaveActions saved={saved} dirty={dirty} onSave={onSave} onClear={onClear} />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>
          {field.name}
          {field.required ? <span className="text-destructive">*</span> : null}
          <span className="font-normal text-muted-foreground">{field.type}</span>
        </Label>
        <SaveActions saved={saved} dirty={dirty} onSave={onSave} onClear={onClear} />
      </div>
      {field.type === "json" ? (
        <Textarea
          id={id}
          value={value}
          aria-invalid={error ? true : undefined}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
          className="field-sizing-fixed min-h-20 font-mono"
        />
      ) : (
        <Input
          id={id}
          type={field.type === "number" ? "number" : "text"}
          value={value}
          aria-invalid={error ? true : undefined}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
        />
      )}
      {field.description ? <p className="text-xs text-muted-foreground">{field.description}</p> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function SaveActions({
  saved,
  dirty,
  onSave,
  onClear,
}: {
  saved: boolean;
  dirty: boolean;
  onSave?: () => void;
  onClear?: () => void;
}) {
  if (!onSave) return null;
  return (
    <div className="flex shrink-0 gap-1">
      <Button type="button" variant="outline" size="xs" disabled={saved && !dirty} onClick={onSave}>
        {saved && !dirty ? "저장됨" : saved ? "값 갱신" : "값 저장"}
      </Button>
      {saved && onClear ? (
        <Button type="button" variant="ghost" size="xs" onClick={onClear}>
          지우기
        </Button>
      ) : null}
    </div>
  );
}

function fieldValues(
  fields: ToolField[],
  saved: ReturnType<typeof readSavedToolFields>,
  serverName: string,
  toolName: string,
  edits: Record<string, string>,
) {
  const values = Object.fromEntries(
    fields.map((field) => [field.name, field.type === "boolean" ? "false" : ""]),
  );
  if (toolName) {
    for (const field of saved) {
      if (field.server === serverName && field.tool === toolName && field.name in values) {
        values[field.name] = field.raw;
      }
    }
  }
  for (const [name, value] of Object.entries(edits)) {
    if (name in values) values[name] = value;
  }
  return values;
}

function actionLabel(kind: CapabilityTarget["kind"]): string {
  if (kind === "tool") return "Tool 실행";
  if (kind === "resource") return "Resource 읽기";
  return "Prompt 가져오기";
}

function parseFields(
  fields: ToolField[],
  values: Record<string, string>,
): { values: Record<string, unknown>; errors: Record<string, string> } {
  const nextErrors: Record<string, string> = {};
  const args: Record<string, unknown> = {};
  for (const field of fields) {
    const raw = values[field.name] ?? "";
    if (field.type === "boolean") {
      args[field.name] = raw === "true";
      continue;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      if (field.required) nextErrors[field.name] = "값을 입력하세요.";
      continue;
    }
    if (field.type === "number") {
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        nextErrors[field.name] = "숫자를 입력하세요.";
        continue;
      }
      args[field.name] = parsed;
      continue;
    }
    if (field.type === "json") {
      try {
        args[field.name] = JSON.parse(trimmed) as unknown;
      } catch {
        nextErrors[field.name] = "JSON 형식이 올바르지 않습니다.";
      }
      continue;
    }
    args[field.name] = trimmed;
  }
  return { values: args, errors: nextErrors };
}

function buildInvoke(target: CapabilityTarget, args: Record<string, unknown>): McpInvokeBody {
  if (target.kind === "tool") {
    return { kind: "tool", name: target.item.name, arguments: args };
  }
  if (target.kind === "resource") {
    return { kind: "resource", uri: target.item.uri };
  }
  const promptArgs: Record<string, string> = {};
  for (const [key, value] of Object.entries(args)) {
    promptArgs[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return { kind: "prompt", name: target.item.name, arguments: promptArgs };
}

function isToolError(value: unknown): boolean {
  return typeof value === "object" && value !== null && "isError" in value && value.isError === true;
}
