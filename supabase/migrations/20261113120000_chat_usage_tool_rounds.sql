-- Gem tool-calling metering.
--
-- 1. increment_chat_usage_capped: typed messages count only while
--    message_count < p_limit, so rejected (429) requests cannot inflate the count.
--    Returns the would-be count (limit + 1 once the cap is reached).
--    The old increment_chat_usage(uuid, date) stays for the currently deployed function.
-- 2. tool_round_count + increment_chat_tool_round: requests answering a model function
--    call are allowed while tool_round_count < p_max_ratio * greatest(1, least(message_count, p_daily_limit)).
--    No row today (a conversation that crossed midnight) allows p_max_ratio * 1.
--    Returns the new tool_round_count, or -1 when the cap is reached.
--
-- Worst case per user per day: message_count <= limit and
-- tool_round_count <= ratio * limit.
-- Mirrored in supabase/functions/gemini-chat/metering.ts (keep in step).
begin;

alter table public.chat_usage_daily
  add column if not exists tool_round_count integer not null default 0;

create or replace function public.increment_chat_usage_capped(p_user_id uuid, p_day date, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  insert into public.chat_usage_daily as u (user_id, day, message_count)
  values (p_user_id, p_day, 1)
  on conflict (user_id, day)
  do update set
    message_count = u.message_count + 1,
    updated_at = now()
  where u.message_count < p_limit
  returning u.message_count into v_count;

  if v_count is not null then
    return v_count;
  end if;

  -- At the cap: nothing was written; report the would-be count.
  select u.message_count + 1 into v_count
  from public.chat_usage_daily u
  where u.user_id = p_user_id and u.day = p_day;
  return coalesce(v_count, 1);
end;
$$;

create or replace function public.increment_chat_tool_round(
  p_user_id uuid,
  p_day date,
  p_max_ratio integer,
  p_daily_limit integer
)
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  with bumped as (
    insert into public.chat_usage_daily as u (user_id, day, message_count, tool_round_count)
    select p_user_id, p_day, 0, 1
    where p_max_ratio >= 1
    on conflict (user_id, day)
    do update set
      tool_round_count = u.tool_round_count + 1,
      updated_at = now()
    where u.tool_round_count < p_max_ratio * greatest(1, least(u.message_count, p_daily_limit))
    returning u.tool_round_count
  )
  select coalesce((select tool_round_count from bumped), -1);
$$;

revoke all on function public.increment_chat_usage_capped(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.increment_chat_usage_capped(uuid, date, integer) to service_role;

revoke all on function public.increment_chat_tool_round(uuid, date, integer, integer) from public, anon, authenticated;
grant execute on function public.increment_chat_tool_round(uuid, date, integer, integer) to service_role;

commit;
