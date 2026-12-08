-- supabase/schema.sql
-- Chạy một lần trong Supabase SQL Editor để tạo bảng ghi nhận phiên.

begin;

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  amount_cents bigint not null,
  created_at timestamptz not null default now(),
  day date generated always as (
    (created_at at time zone 'Asia/Ho_Chi_Minh')::date
  ) stored not null,

  constraint sessions_amount_cents_safe_integer
    check (amount_cents between -9007199254740991 and 9007199254740991)
);

create index sessions_day_created_at_idx
  on public.sessions (day desc, created_at desc, id desc);

alter table public.sessions enable row level security;

revoke all privileges on table public.sessions
  from public, anon, authenticated, service_role;

-- Chỉ API chạy trên server dùng service_role để truy cập bảng.
-- Khi sửa phiên, chỉ cho cập nhật số tiền. Ngày và giờ gốc được giữ lại.
grant select, delete on table public.sessions to service_role;
grant insert (id, amount_cents) on table public.sessions to service_role;
grant update (amount_cents) on table public.sessions to service_role;

commit;