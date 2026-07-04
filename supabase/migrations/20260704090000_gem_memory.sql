-- Per-user long-term memory for the Gem stylist.
begin;

create table if not exists public.gem_memory (
  user_id uuid primary key references auth.users(id) on delete cascade,
  summary text not null default '',
  facts jsonb not null default '[]'::jsonb,
  pending_turns jsonb not null default '[]'::jsonb,
  turns_since_update integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.gem_memory enable row level security;

create policy "gem_memory_select_own" on public.gem_memory
  for select using (auth.uid() = user_id);
create policy "gem_memory_insert_own" on public.gem_memory
  for insert with check (auth.uid() = user_id);
create policy "gem_memory_update_own" on public.gem_memory
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.gem_memory to authenticated;

commit;
