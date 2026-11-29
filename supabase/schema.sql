-- Chạy toàn bộ file này trong Supabase > SQL Editor
create extension if not exists vector;

create table if not exists wallets (
  user_id text primary key,
  display_name text,
  balance numeric not null default 0
);

create table if not exists guardian_links (
  protected_user text references wallets(user_id),
  guardian_user text references wallets(user_id),
  primary key (protected_user, guardian_user)
);

create table if not exists blacklist (
  id bigserial primary key,
  account text,
  phone text,
  source text not null default 'seed',      -- seed | community
  scam_type text,
  embedding vector(1536),                    -- dùng ngày 1/12 (tuỳ chọn)
  created_at timestamptz default now(),
  check (account is not null or phone is not null)
);
create index if not exists blacklist_account_idx on blacklist(account);
create index if not exists blacklist_phone_idx on blacklist(phone);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id text references wallets(user_id),
  recipient_account text not null,
  recipient_phone text,
  recipient_name text,
  amount numeric not null,
  note text,
  -- completed | pending | blocked | rejected
  status text not null default 'pending',
  risk_score int,
  transcript text,
  qa_history jsonb default '[]',
  guardian_decision text,                    -- block | allow
  created_at timestamptz default now()
);
create index if not exists tx_user_idx on transactions(user_id);
create index if not exists tx_status_idx on transactions(status);

create table if not exists dossiers (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid references transactions(id),
  scam_type text,
  entities jsonb,
  evidence jsonb,
  created_at timestamptz default now()
);

-- Realtime cho màn Giám hộ
alter publication supabase_realtime add table transactions;

-- SEED (dữ liệu tổng hợp, không phải tài khoản thật)
insert into wallets(user_id, display_name, balance) values
  ('user_a','Bác Lan (người dùng cần bảo vệ)', 20000000),
  ('user_b','Anh Minh (nạn nhân thứ hai)', 15000000),
  ('guardian_a','Chị Hoa (người giám hộ của Bác Lan)', 50000000)
on conflict do nothing;

insert into guardian_links values ('user_a','guardian_a') on conflict do nothing;

insert into transactions(user_id, recipient_account, recipient_name, amount, status) values
  ('user_a','0011223344','TRAN THI HOA',500000,'completed'),
  ('user_b','0055667788','LE VAN NAM',300000,'completed');

insert into blacklist(account, phone, source, scam_type) values
  ('9704000011112222', null, 'seed', 'Giả danh công an'),
  ('9704000033334444', null, 'seed', 'Giả shipper'),
  (null, '0900000001', 'seed', 'Giả danh công an');
