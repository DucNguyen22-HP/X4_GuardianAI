begin;

do $$
declare
  pk_cols text;
begin
  select string_agg(a.attname, ',' order by k.pos)
  into pk_cols
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  cross join lateral unnest(c.conkey) with ordinality as k(attnum, pos)
  join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
  where n.nspname = 'public'
    and t.relname = 'guardian_links'
    and c.contype = 'p';

  if pk_cols is distinct from 'id' then
    alter table public.guardian_links
      drop constraint if exists guardian_links_pkey;
    alter table public.guardian_links
      alter column protected_user drop not null,
      alter column guardian_user drop not null;
    alter table public.guardian_links
      add constraint guardian_links_pkey primary key (id);
  else
    alter table public.guardian_links
      alter column protected_user drop not null,
      alter column guardian_user drop not null;
  end if;
end;
$$;

commit;