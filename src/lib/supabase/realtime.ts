import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";

type RemoteHandlers = {
  session: () => void;
  tools: () => void;
  connections: () => void;
};

export function subscribeRemote(userId: string, handlers: RemoteHandlers): () => void {
  const supabase = getSupabase();
  if (!supabase) return () => {};

  const filter = `user_id=eq.${userId}`;
  const channel: RealtimeChannel = supabase
    .channel(`storage-${userId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "chat_rooms", filter },
      () => handlers.session(),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "chat_messages", filter },
      () => handlers.session(),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "chat_settings", filter },
      () => handlers.session(),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "saved_tool_fields", filter },
      () => handlers.tools(),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "mcp_connections", filter },
      () => handlers.connections(),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
