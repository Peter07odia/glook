-- Atomic message append for ai_chat_sessions.
-- The client previously did fetch → append → update on the messages jsonb
-- column, which silently drops messages when two writes race (e.g. a quick
-- second chat message while the first is persisting). A single jsonb concat
-- in SQL is atomic per statement.
-- SECURITY INVOKER (the default) keeps RLS enforcement: users can only
-- append to sessions their row-level policies let them update.

create or replace function public.append_chat_session_message(
  p_session_id uuid,
  p_message jsonb
)
returns void
language sql
security invoker
set search_path = public
as $$
  update ai_chat_sessions
  set messages = coalesce(messages, '[]'::jsonb) || jsonb_build_array(p_message),
      updated_at = now()
  where id = p_session_id;
$$;

revoke execute on function public.append_chat_session_message(uuid, jsonb) from public;
grant execute on function public.append_chat_session_message(uuid, jsonb) to authenticated, anon, service_role;
