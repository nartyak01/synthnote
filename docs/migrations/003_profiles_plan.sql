-- 003_profiles_plan.sql
-- Thêm cột plan vào profiles (display-only MVP; chưa billing)
-- Chạy sau 001_v2_initial.sql

alter table public.profiles
  add column if not exists plan text not null default 'free';

alter table public.profiles
  alter column plan set default 'free';

alter table public.profiles
  drop constraint if exists profiles_plan_check;

alter table public.profiles
  add constraint profiles_plan_check
  check (plan in ('demo', 'free', 'standard', 'ultra'));

-- Backfill user cũ (nếu đã có row nhưng plan null — phòng khi apply từng bước)
update public.profiles set plan = 'free' where plan is null;
