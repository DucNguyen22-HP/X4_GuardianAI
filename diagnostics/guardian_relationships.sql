-- Read-only AUTH-04A diagnostics. Execute manually with a read-only database role.
select count(*) as total_relationships from public.guardian_links;
select status, count(*) from public.guardian_links group by status order by status;
select count(*) as missing_uuid
from public.guardian_links
where protected_auth_user_id is null or guardian_auth_user_id is null;
select count(*) as invalid_profiles
from public.guardian_links g
left join public.profiles p1 on p1.id = g.protected_auth_user_id
left join public.profiles p2 on p2.id = g.guardian_auth_user_id
where p1.id is null or p2.id is null;
select protected_auth_user_id, guardian_auth_user_id, count(*)
from public.guardian_links
where status in ('pending', 'active')
group by protected_auth_user_id, guardian_auth_user_id
having count(*) > 1;
select count(*) as invalid_status
from public.guardian_links
where status not in ('pending', 'active', 'rejected', 'revoked');
select indexname
from pg_indexes
where schemaname = 'public'
  and tablename = 'guardian_links'
  and indexname = 'guardian_links_pending_active_pair_uidx';
select count(*) as legacy_fields_preserved
from public.guardian_links
where protected_user is not null or guardian_user is not null;