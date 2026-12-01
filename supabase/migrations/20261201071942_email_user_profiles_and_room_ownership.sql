-- Applied remotely as migration 20261201071942.
create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  constraint profiles_email_not_blank check (char_length(btrim(email)) >= 3)
);

alter table public.profiles enable row level security;

create policy profiles_select
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

revoke all on table public.profiles from public, anon;
grant select on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

create or replace function private.sync_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_anonymous or new.email is null or btrim(new.email) = '' then
    return new;
  end if;

  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do update
    set email = excluded.email
    where public.profiles.email is distinct from excluded.email;

  return new;
end;
$$;

revoke all on function private.sync_profile() from public, anon, authenticated;

drop trigger if exists on_auth_user_profile on auth.users;
create trigger on_auth_user_profile
  after insert or update of email on auth.users
  for each row
  execute function private.sync_profile();

alter table public.chat_rooms
  add constraint chat_rooms_id_user_key unique (id, user_id);

alter table public.chat_messages
  drop constraint chat_messages_room_id_fkey;

alter table public.chat_messages
  add constraint chat_messages_room_user_fkey
  foreign key (room_id, user_id)
  references public.chat_rooms (id, user_id)
  on delete cascade;

create index chat_messages_room_user_idx
  on public.chat_messages (room_id, user_id);

drop index public.chat_messages_room_position_idx;

create unique index chat_messages_room_position_idx
  on public.chat_messages (room_id, "position");

drop policy chat_rooms_select on public.chat_rooms;
drop policy chat_rooms_insert on public.chat_rooms;
drop policy chat_rooms_update on public.chat_rooms;
drop policy chat_rooms_delete on public.chat_rooms;

create policy chat_rooms_select
  on public.chat_rooms
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy chat_rooms_insert
  on public.chat_rooms
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy chat_rooms_update
  on public.chat_rooms
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy chat_rooms_delete
  on public.chat_rooms
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

drop policy chat_messages_select on public.chat_messages;
drop policy chat_messages_insert on public.chat_messages;
drop policy chat_messages_update on public.chat_messages;
drop policy chat_messages_delete on public.chat_messages;

create policy chat_messages_select
  on public.chat_messages
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy chat_messages_insert
  on public.chat_messages
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1
      from public.chat_rooms rooms
      where rooms.id = room_id
        and rooms.user_id = (select auth.uid())
    )
  );

create policy chat_messages_update
  on public.chat_messages
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1
      from public.chat_rooms rooms
      where rooms.id = room_id
        and rooms.user_id = (select auth.uid())
    )
  );

create policy chat_messages_delete
  on public.chat_messages
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

drop policy chat_settings_select on public.chat_settings;
drop policy chat_settings_insert on public.chat_settings;
drop policy chat_settings_update on public.chat_settings;
drop policy chat_settings_delete on public.chat_settings;

create policy chat_settings_select
  on public.chat_settings
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy chat_settings_insert
  on public.chat_settings
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and (
      active_room_id is null
      or exists (
        select 1
        from public.chat_rooms rooms
        where rooms.id = active_room_id
          and rooms.user_id = (select auth.uid())
      )
    )
  );

create policy chat_settings_update
  on public.chat_settings
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and (
      active_room_id is null
      or exists (
        select 1
        from public.chat_rooms rooms
        where rooms.id = active_room_id
          and rooms.user_id = (select auth.uid())
      )
    )
  );

create policy chat_settings_delete
  on public.chat_settings
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

drop policy mcp_connections_select on public.mcp_connections;
drop policy mcp_connections_insert on public.mcp_connections;
drop policy mcp_connections_update on public.mcp_connections;
drop policy mcp_connections_delete on public.mcp_connections;

create policy mcp_connections_select
  on public.mcp_connections
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy mcp_connections_insert
  on public.mcp_connections
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy mcp_connections_update
  on public.mcp_connections
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy mcp_connections_delete
  on public.mcp_connections
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

drop policy saved_tool_fields_select on public.saved_tool_fields;
drop policy saved_tool_fields_insert on public.saved_tool_fields;
drop policy saved_tool_fields_update on public.saved_tool_fields;
drop policy saved_tool_fields_delete on public.saved_tool_fields;

create policy saved_tool_fields_select
  on public.saved_tool_fields
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy saved_tool_fields_insert
  on public.saved_tool_fields
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy saved_tool_fields_update
  on public.saved_tool_fields
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy saved_tool_fields_delete
  on public.saved_tool_fields
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );
