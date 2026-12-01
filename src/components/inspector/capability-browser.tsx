"use client";

import { useState } from "react";
import { CapabilityTester, type CapabilityTarget } from "@/components/inspector/capability-tester";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { firstCapabilityKey, isCapabilityTab } from "@/lib/inspector/format";
import type { CapabilityTab, ServerCatalog } from "@/lib/inspector/types";
import { cn } from "@/lib/utils";

type CapabilityBrowserProps = {
  serverName: string;
  catalog: ServerCatalog;
  sessionId: string;
  onSessionLost: () => void;
};

const tabs: { value: CapabilityTab; label: string; empty: string }[] = [
  { value: "tools", label: "Tools", empty: "표시할 Tool이 없습니다." },
  { value: "resources", label: "Resources", empty: "표시할 Resource가 없습니다." },
  { value: "prompts", label: "Prompts", empty: "표시할 Prompt가 없습니다." },
];

export function CapabilityBrowser({
  serverName,
  catalog,
  sessionId,
  onSessionLost,
}: CapabilityBrowserProps) {
  const [tab, setTab] = useState<CapabilityTab>("tools");
  const [selectedKey, setSelectedKey] = useState<string | null>(() =>
    firstCapabilityKey("tools", catalog),
  );
  const current = tabs.find((item) => item.value === tab) ?? tabs[0];
  const entries = entriesFor(tab, catalog);
  const selected = entries.find((entry) => entry.key === selectedKey) ?? null;

  function selectTab(value: unknown) {
    if (!isCapabilityTab(value)) return;
    setTab(value);
    setSelectedKey(firstCapabilityKey(value, catalog));
  }

  return (
    <Tabs value={tab} onValueChange={selectTab} className="min-h-80 flex-1 gap-0 md:min-h-0">
      <div className="border-b px-3">
        <TabsList variant="line" className="h-10">
          {tabs.map((item) => (
            <TabsTrigger key={item.value} value={item.value}>
              {item.label}
              <span className="text-xs text-muted-foreground">{countFor(item.value, catalog)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {entries.length === 0 ? (
        <p className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
          {current.empty}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <ul className="max-h-56 overflow-y-auto border-b p-2 lg:max-h-none lg:w-72 lg:shrink-0 lg:border-r lg:border-b-0">
            {entries.map((entry) => {
              const pressed = entry.key === selectedKey;
              return (
                <li key={entry.key}>
                  <button
                    type="button"
                    aria-pressed={pressed}
                    className={cn(
                      "w-full rounded-lg px-2 py-2 text-left",
                      pressed ? "bg-muted" : "hover:bg-muted/60",
                    )}
                    onClick={() => setSelectedKey(entry.key)}
                  >
                    <span className="block truncate text-sm font-medium">{entry.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{entry.detail}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="min-w-0 flex-1 overflow-y-auto p-4">
            {selected ? (
              <CapabilityTester
                key={`${tab}:${selected.key}`}
                serverName={serverName}
                sessionId={sessionId}
                onSessionLost={onSessionLost}
                target={selected.tester}
              />
            ) : (
              <p className="text-sm text-muted-foreground">항목을 선택하세요.</p>
            )}
          </div>
        </div>
      )}
    </Tabs>
  );
}

type CapabilityEntry = {
  key: string;
  title: string;
  detail: string;
  tester: CapabilityTarget;
};

function entriesFor(tab: CapabilityTab, catalog: ServerCatalog): CapabilityEntry[] {
  if (tab === "tools") {
    return catalog.tools.map((item) => ({
      key: item.name,
      title: item.name,
      detail: item.description,
      tester: { kind: "tool", item },
    }));
  }
  if (tab === "resources") {
    return catalog.resources.map((item) => ({
      key: item.uri,
      title: item.name,
      detail: item.uri,
      tester: { kind: "resource", item },
    }));
  }
  return catalog.prompts.map((item) => ({
    key: item.name,
    title: item.name,
    detail: item.description,
    tester: { kind: "prompt", item },
  }));
}

function countFor(tab: CapabilityTab, catalog: ServerCatalog): number {
  if (tab === "tools") return catalog.tools.length;
  if (tab === "resources") return catalog.resources.length;
  return catalog.prompts.length;
}
