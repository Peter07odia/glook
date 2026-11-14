-- Separate daily counter for Gem tool-continuation requests (the client answering
-- a model function call). Typed messages keep counting through increment_chat_usage
-- against CHAT_DAILY_MESSAGE_LIMIT; tool rounds are allowed while under
-- p_max_ratio x today's message_count.
begin;

alter table public.chat_usage_daily
  add column if not exists tool_round_count integer not null default 0;

-- Returns the new tool_round_count, or -1 when the cap is reached (including when
-- the user has sent no typed message today, so no row exists).
create or replace function public.increment_chat_tool_round(p_user_id uuid, p_day date, p_max_ratio integer)
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  with bumped as (
    update public.chat_usage_daily
    set tool_round_count = tool_round_count + 1,
        updated_at = now()
    where user_id = p_user_id
      and day = p_day
      and tool_round_count < p_max_ratio * message_count
    returning tool_round_count
  )
  select coalesce((select tool_round_count from bumped), -1);
$$;

revoke all on function public.increment_chat_tool_round(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.increment_chat_tool_round(uuid, date, integer) to service_role;

commit;
