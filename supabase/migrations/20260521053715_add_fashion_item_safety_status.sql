alter table public.fashion_items
add column if not exists safety_status text not null default 'unchecked',
add column if not exists safety_reason text,
add column if not exists safety_metadata jsonb,
add column if not exists safety_checked_at timestamptz;

alter table public.fashion_items
drop constraint if exists fashion_items_safety_status_check;

alter table public.fashion_items
add constraint fashion_items_safety_status_check
check (safety_status in ('unchecked', 'checking', 'allowed', 'blocked', 'review'));

create index if not exists idx_fashion_items_safety_status
on public.fashion_items (safety_status);

comment on column public.fashion_items.safety_status is
'Pre-flight content safety status for virtual try-on item ingestion: unchecked, checking, allowed, blocked, or review.';

comment on column public.fashion_items.safety_reason is
'Provider reason for a blocked or review item safety decision, when available.';

comment on column public.fashion_items.safety_metadata is
'Raw normalized provider content-safety metadata captured during item ingestion or flat-lay conversion.';

comment on column public.fashion_items.safety_checked_at is
'Timestamp when the item safety signal was last updated.';
