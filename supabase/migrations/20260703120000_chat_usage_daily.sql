-- Daily chat usage counters for the gemini-chat proxy rate limit.
begin;

create table if not exists public.chat_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  message_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Service-role only: RLS enabled with no policies blocks anon/authenticated.
alter table public.chat_usage_daily enable row level security;

-- Lives in public (not app_private) because PostgREST can only call functions
-- in exposed schemas; execute is limited to the service role.
create or replace function public.increment_chat_usage(p_user_id uuid, p_day date)
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.chat_usage_daily (user_id, day, message_count)
  values (p_user_id, p_day, 1)
  on conflict (user_id, day)
  do update set
    message_count = chat_usage_daily.message_count + 1,
    updated_at = now()
  returning message_count;
$$;

revoke all on function public.increment_chat_usage(uuid, date) from public, anon, authenticated;
grant execute on function public.increment_chat_usage(uuid, date) to service_role;

commit;
