-- Wear tracking: whether the user actually wore a planned outfit
-- ('worn' | 'changed' | 'skipped') and when they answered.
alter table public.planned_outfits
  add column if not exists worn_status text null check (worn_status in ('worn', 'changed', 'skipped')),
  add column if not exists worn_confirmed_at timestamptz null;
