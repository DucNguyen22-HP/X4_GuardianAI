begin;

alter table public.wallets
  add column if not exists auth_user_id uuid references public.profiles(id) on delete restrict;

alter table public.transactions
  add column if not exists auth_user_id uuid references public.profiles(id) on delete restrict,
  add column if not exists guardian_auth_user_id uuid references public.profiles(id) on delete restrict;

alter table public.guardian_links
  add column if not exists protected_auth_user_id uuid references public.profiles(id) on delete restrict,
  add column if not exists guardian_auth_user_id uuid references public.profiles(id) on delete restrict;

create unique index if not exists wallets_auth_user_uidx
  on public.wallets(auth_user_id)
  where auth_user_id is not null;

create index if not exists transactions_auth_user_idx
  on public.transactions(auth_user_id);
create index if not exists transactions_guardian_auth_user_idx
  on public.transactions(guardian_auth_user_id);
create index if not exists guardian_links_protected_auth_user_idx
  on public.guardian_links(protected_auth_user_id);
create index if not exists guardian_links_guardian_auth_user_idx
  on public.guardian_links(guardian_auth_user_id);

do $$
declare
  unresolved text;
  missing_profiles text;
  conflicts text;
begin
  select string_agg(identity_id, ', ' order by identity_id) into unresolved
  from (
    select distinct w.user_id identity_id from public.wallets w
    left join public.legacy_identity_map m on m.legacy_id = w.user_id
    where m.auth_user_id is null
    union
    select distinct t.user_id from public.transactions t
    left join public.legacy_identity_map m on m.legacy_id = t.user_id
    where m.auth_user_id is null
    union
    select distinct t.guardian_id from public.transactions t
    left join public.legacy_identity_map m on m.legacy_id = t.guardian_id
    where t.guardian_id is not null and m.auth_user_id is null
    union
    select distinct g.protected_user from public.guardian_links g
    left join public.legacy_identity_map m on m.legacy_id = g.protected_user
    where m.auth_user_id is null
    union
    select distinct g.guardian_user from public.guardian_links g
    left join public.legacy_identity_map m on m.legacy_id = g.guardian_user
    where m.auth_user_id is null
  ) x;
  if unresolved is not null then
    raise exception 'AUTH-02C preflight: unresolved legacy identities: %', unresolved;
  end if;

  select string_agg(legacy_id, ', ' order by legacy_id) into missing_profiles
  from public.legacy_identity_map m
  left join public.profiles p on p.id = m.auth_user_id
  where m.auth_user_id is not null and p.id is null;
  if missing_profiles is not null then
    raise exception 'AUTH-02C preflight: mappings without profiles: %', missing_profiles;
  end if;

  select string_agg(conflict_key, ', ' order by conflict_key) into conflicts
  from (
    select 'wallets:' || w.user_id conflict_key
    from public.wallets w join public.legacy_identity_map m on m.legacy_id = w.user_id
    where w.auth_user_id is not null and w.auth_user_id is distinct from m.auth_user_id
    union
    select 'transactions.owner:' || t.id::text
    from public.transactions t join public.legacy_identity_map m on m.legacy_id = t.user_id
    where t.auth_user_id is not null and t.auth_user_id is distinct from m.auth_user_id
    union
    select 'transactions.guardian:' || t.id::text
    from public.transactions t join public.legacy_identity_map m on m.legacy_id = t.guardian_id
    where t.guardian_id is not null and t.guardian_auth_user_id is not null
      and t.guardian_auth_user_id is distinct from m.auth_user_id
    union
    select 'guardian_links.protected:' || g.protected_user || ':' || g.guardian_user
    from public.guardian_links g join public.legacy_identity_map m on m.legacy_id = g.protected_user
    where g.protected_auth_user_id is not null
      and g.protected_auth_user_id is distinct from m.auth_user_id
    union
    select 'guardian_links.guardian:' || g.protected_user || ':' || g.guardian_user
    from public.guardian_links g join public.legacy_identity_map m on m.legacy_id = g.guardian_user
    where g.guardian_auth_user_id is not null
      and g.guardian_auth_user_id is distinct from m.auth_user_id
  ) x;
  if conflicts is not null then
    raise exception 'AUTH-02C preflight: conflicting UUID values: %', conflicts;
  end if;
end;
$$;

update public.wallets w
set auth_user_id = m.auth_user_id
from public.legacy_identity_map m
where m.legacy_id = w.user_id and w.auth_user_id is null;

update public.transactions t
set auth_user_id = m.auth_user_id
from public.legacy_identity_map m
where m.legacy_id = t.user_id and t.auth_user_id is null;

update public.transactions t
set guardian_auth_user_id = m.auth_user_id
from public.legacy_identity_map m
where t.guardian_id is not null
  and m.legacy_id = t.guardian_id
  and t.guardian_auth_user_id is null;

update public.guardian_links g
set protected_auth_user_id = m.auth_user_id
from public.legacy_identity_map m
where m.legacy_id = g.protected_user
  and g.protected_auth_user_id is null;

update public.guardian_links g
set guardian_auth_user_id = m.auth_user_id
from public.legacy_identity_map m
where m.legacy_id = g.guardian_user
  and g.guardian_auth_user_id is null;

do $$
declare
  failure_count integer;
begin
  select count(*) into failure_count
  from (
    select 1 from public.wallets w
    join public.legacy_identity_map m on m.legacy_id = w.user_id
    where w.auth_user_id is null limit 1
  ) checks;
  if failure_count > 0 then raise exception 'AUTH-02C postflight failed: wallet owner UUID is NULL'; end if;

  if exists (
    select 1 from public.transactions t
    join public.legacy_identity_map m on m.legacy_id = t.user_id
    where t.auth_user_id is null
  ) then
    raise exception 'AUTH-02C postflight failed: transaction owner UUID is NULL';
  end if;
  if exists (
    select 1 from public.transactions t
    join public.legacy_identity_map m on m.legacy_id = t.guardian_id
    where t.guardian_id is not null and t.guardian_auth_user_id is null
  ) then
    raise exception 'AUTH-02C postflight failed: transaction Guardian UUID is NULL';
  end if;
  if exists (
    select 1 from public.guardian_links g
    join public.legacy_identity_map m on m.legacy_id = g.protected_user
    where g.protected_auth_user_id is null
  ) then
    raise exception 'AUTH-02C postflight failed: protected link UUID is NULL';
  end if;
  if exists (
    select 1 from public.guardian_links g
    join public.legacy_identity_map m on m.legacy_id = g.guardian_user
    where g.guardian_auth_user_id is null
  ) then
    raise exception 'AUTH-02C postflight failed: Guardian link UUID is NULL';
  end if;
  if exists (
    select 1 from public.wallets w
    join public.legacy_identity_map m on m.legacy_id = w.user_id
    where w.auth_user_id is distinct from m.auth_user_id
  ) then
    raise exception 'AUTH-02C postflight failed: wallet UUID conflict';
  end if;
  if exists (
    select 1 from public.transactions t
    join public.legacy_identity_map m on m.legacy_id = t.user_id
    where t.auth_user_id is distinct from m.auth_user_id
  ) then
    raise exception 'AUTH-02C postflight failed: transaction owner UUID conflict';
  end if;
  if exists (
    select 1 from public.transactions t
    join public.legacy_identity_map m on m.legacy_id = t.guardian_id
    where t.guardian_id is not null and t.guardian_auth_user_id is distinct from m.auth_user_id
  ) then
    raise exception 'AUTH-02C postflight failed: transaction Guardian UUID conflict';
  end if;
  if exists (
    select 1 from public.guardian_links g
    join public.legacy_identity_map m on m.legacy_id = g.protected_user
    where g.protected_auth_user_id is distinct from m.auth_user_id
  ) then
    raise exception 'AUTH-02C postflight failed: protected link UUID conflict';
  end if;
  if exists (
    select 1 from public.guardian_links g
    join public.legacy_identity_map m on m.legacy_id = g.guardian_user
    where g.guardian_auth_user_id is distinct from m.auth_user_id
  ) then
    raise exception 'AUTH-02C postflight failed: Guardian link UUID conflict';
  end if;
end;
$$;

-- Validation queries after migration:
-- select count(*), sum(balance) from public.wallets;
-- select count(*) from public.transactions;
-- select count(*) from public.guardian_links;
-- select count(*) from public.dossiers;
-- select count(*) from public.blacklist;
-- select 'wallets', count(*) from public.wallets where auth_user_id is null
-- union all select 'transactions.owner', count(*) from public.transactions where auth_user_id is null
-- union all select 'transactions.guardian', count(*) from public.transactions where guardian_id is not null and guardian_auth_user_id is null
-- union all select 'guardian_links.protected', count(*) from public.guardian_links where protected_auth_user_id is null
-- union all select 'guardian_links.guardian', count(*) from public.guardian_links where guardian_auth_user_id is null;
-- select count(*) from public.dossiers d left join public.transactions t on t.id = d.transaction_id where t.id is null;

commit;