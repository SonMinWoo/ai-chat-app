import type { ConnectedSession } from "@/lib/mcp/connected-sessions";
import { getSupabase } from "@/lib/supabase/client";

type ConnectionRow = {
  session_id: string;
  name: string;
  position: number;
};

export async function loadConnections(userId: string): Promise<ConnectedSession[]> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase 설정이 없습니다.");

  const { data, error } = await supabase
    .from("mcp_connections")
    .select("session_id, name, position")
    .eq("user_id", userId)
    .order("position", { ascending: true });
  if (error) throw new Error(error.message);
  if (!Array.isArray(data)) return [];

  return (data as ConnectionRow[])
    .filter((row) => row.session_id && row.name.trim())
    .map((row) => ({ id: row.session_id, name: row.name }));
}

export async function saveConnections(
  userId: string,
  sessions: ConnectedSession[],
): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;

  if (sessions.length > 0) {
    const upserted = await supabase.from("mcp_connections").upsert(
      sessions.map((session, position) => ({
        user_id: userId,
        session_id: session.id,
        name: session.name,
        position,
      })),
      { onConflict: "user_id,session_id" },
    );
    if (upserted.error) return false;
  }

  const ids = sessions.map((session) => session.id);
  let query = supabase.from("mcp_connections").delete().eq("user_id", userId);
  if (ids.length > 0) query = query.not("session_id", "in", `(${ids.join(",")})`);
  const deleted = await query;
  return !deleted.error;
}
