create table if not exists public.legacy_identity_map (
  legacy_id text primary key,
  identity_kind text not null,
  auth_user_id uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  migrated_at timestamptz,
  constraint legacy_identity_map_kind_check
    check (identity_kind in ('user', 'guardian')),
  constraint legacy_identity_map_migrated_check
    check (auth_user_id is not null or migrated_at is null)
);

alter table public.legacy_identity_map enable row level security;

revoke all on table public.legacy_identity_map from public, anon, authenticated;
grant all on table public.legacy_identity_map to service_role;

create unique index if not exists legacy_identity_map_auth_user_uidx
  on public.legacy_identity_map(auth_user_id)
  where auth_user_id is not null;

insert into public.legacy_identity_map (legacy_id, identity_kind, auth_user_id, migrated_at)
values
  ('user_a', 'user', null, null),
  ('user_b', 'user', null, null),
  ('guardian_a', 'guardian', null, null)
on conflict (legacy_id) do nothing;