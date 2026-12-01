alter table transactions
  add column if not exists verdict text,
  add column if not exists reasons jsonb default '[]',
  add column if not exists scam_type text,
  add column if not exists evidence_quotes jsonb default '[]',
  add column if not exists final_risk int,
  add column if not exists guardian_id text,
  add column if not exists guardian_decided_at timestamptz,
  add column if not exists updated_at timestamptz default now();

delete from blacklist a using blacklist b
  where a.id > b.id and a.account is not null and a.account = b.account;
delete from blacklist a using blacklist b
  where a.id > b.id and a.phone is not null and a.phone = b.phone;
create unique index if not exists blacklist_account_uidx on blacklist(account) where account is not null;
create unique index if not exists blacklist_phone_uidx on blacklist(phone) where phone is not null;

delete from dossiers a using dossiers b
  where a.id > b.id and a.transaction_id = b.transaction_id;
create unique index if not exists dossiers_tx_uidx on dossiers(transaction_id);

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
notify pgrst, 'reload schema';