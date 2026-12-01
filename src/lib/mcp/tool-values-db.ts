import type { SavedToolField } from "@/lib/mcp/saved-tool-values";
import { getSupabase } from "@/lib/supabase/client";

type FieldRow = {
  server: string;
  tool: string;
  name: string;
  raw: string;
  value: unknown;
};

export async function loadToolFields(userId: string): Promise<SavedToolField[]> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase 설정이 없습니다.");

  const { data, error } = await supabase
    .from("saved_tool_fields")
    .select("server, tool, name, raw, value")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!Array.isArray(data)) return [];

  const fields: SavedToolField[] = [];
  for (const row of data as FieldRow[]) {
    if (!row.server || !row.tool || !row.name || !row.raw) continue;
    fields.push({
      server: row.server,
      tool: row.tool,
      name: row.name,
      raw: row.raw,
      value: row.value,
    });
  }
  return fields;
}

export async function saveToolFields(userId: string, fields: SavedToolField[]): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;

  if (fields.length > 0) {
    const upserted = await supabase.from("saved_tool_fields").upsert(
      fields.map((field) => ({
        user_id: userId,
        server: field.server,
        tool: field.tool,
        name: field.name,
        raw: field.raw,
        value: field.value,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "user_id,server,tool,name" },
    );
    if (upserted.error) return false;
  }

  const existing = await supabase
    .from("saved_tool_fields")
    .select("server, tool, name")
    .eq("user_id", userId);
  if (existing.error) return false;

  const keep = new Set(fields.map((field) => fieldKey(field.server, field.tool, field.name)));
  const stale = ((existing.data ?? []) as Pick<FieldRow, "server" | "tool" | "name">[]).filter(
    (row) => !keep.has(fieldKey(row.server, row.tool, row.name)),
  );
  for (const row of stale) {
    const deleted = await supabase
      .from("saved_tool_fields")
      .delete()
      .eq("user_id", userId)
      .eq("server", row.server)
      .eq("tool", row.tool)
      .eq("name", row.name);
    if (deleted.error) return false;
  }
  return true;
}

function fieldKey(server: string, tool: string, name: string) {
  return `${server}\u0000${tool}\u0000${name}`;
}
