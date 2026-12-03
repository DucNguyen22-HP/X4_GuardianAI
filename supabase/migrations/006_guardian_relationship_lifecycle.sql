begin;

alter table public.guardian_links
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists status text not null default 'active',
  add column if not exists can_view_transactions boolean not null default true,
  add column if not exists can_view_dossiers boolean not null default true,
  add column if not exists can_block boolean not null default true,
  add column if not exists can_allow boolean not null default true,
  add column if not exists invited_at timestamptz not null default now(),
  add column if not exists accepted_at timestamptz,
  add column if not exists rejected_at timestamptz,
  add column if not exists revoked_at timestamptz;

update public.guardian_links
set id = gen_random_uuid()
where id is null;

alter table public.guardian_links
  alter column id set not null;

create unique index if not exists guardian_links_id_uidx on public.guardian_links(id);
create index if not exists guardian_links_status_idx on public.guardian_links(status);
create unique index if not exists guardian_links_pending_active_pair_uidx
  on public.guardian_links(protected_auth_user_id, guardian_auth_user_id)
  where status in ('pending', 'active');

alter table public.guardian_links
  add constraint guardian_links_status_check
  check (status in ('pending', 'active', 'rejected', 'revoked'));

commit;