-- 스레드 추출기 이용권 표. Supabase SQL Editor 에 그대로 붙여 넣고 실행.
-- 로그인한 사용자는 자기 이용권만 읽을 수 있고, 쓰기는 대시보드(service role)에서만.

create table if not exists public.licenses (
  id          bigint generated always as identity primary key,
  email       text not null,                       -- 구매자 이메일 (소문자)
  user_id     uuid references auth.users(id),      -- 로그인 후 자동 연결 (비워도 됨)
  plan        text not null default 'pro',         -- 'pro'
  expires_at  timestamptz,                         -- null 이면 평생
  source      text,                                -- '그로블 평생' / '그로블 월구독' / '제작자' 등
  order_no    text,                                -- 그로블 주문번호
  note        text,
  created_at  timestamptz not null default now()
);

create index if not exists licenses_email_idx on public.licenses (lower(email));
create index if not exists licenses_user_idx on public.licenses (user_id);

alter table public.licenses enable row level security;

-- 내 user_id 이거나, 내 로그인 이메일과 같은 행만 보인다
drop policy if exists "read own license" on public.licenses;
create policy "read own license" on public.licenses
  for select to authenticated
  using (user_id = auth.uid() or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- 이메일은 항상 소문자로 저장
create or replace function public.licenses_lower_email() returns trigger language plpgsql as $$
begin
  new.email := lower(new.email);
  return new;
end $$;
drop trigger if exists licenses_lower_email on public.licenses;
create trigger licenses_lower_email before insert or update on public.licenses
  for each row execute function public.licenses_lower_email();

-- 같은 그로블 주문(order_no)이 두 번 들어가지 않게 (웹훅 재시도 대비)
create unique index if not exists licenses_order_no_key on public.licenses (order_no) where order_no is not null;

-- 사용 예: 그로블에서 평생 이용권이 팔리면
-- insert into public.licenses (email, source, order_no) values ('buyer@example.com', '그로블 평생', 'GRB-12345');
-- 월 구독이면 만료일을 같이
-- insert into public.licenses (email, source, order_no, expires_at) values ('buyer@example.com', '그로블 월구독', 'GRB-12346', now() + interval '31 days');

-- ── 이용권을 처음 켠 시각 (환불 판단용, 2026-10-08) ──
-- 구매자가 확장에 로그인해 이용권을 처음 읽는 순간 확장이 claim_licenses() 를 부른다.
-- activated_at 이 비어 있으면 아직 한 번도 안 쓴 것 → 단순 변심도 환불. 값이 있으면 이미 켜서 쓴 것.
alter table public.licenses add column if not exists activated_at timestamptz;

create or replace function public.claim_licenses() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.licenses
     set user_id      = coalesce(user_id, auth.uid()),
         activated_at = coalesce(activated_at, now())
   where activated_at is null
     and (expires_at is null or expires_at > now())
     and (user_id = auth.uid() or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
end $$;

revoke all on function public.claim_licenses() from public, anon;
grant execute on function public.claim_licenses() to authenticated;

-- ── 제품 구분 (인스타 추출기 추가, 2026-10-12) ──
-- 'threads' = 스레드 추출기, 'instagram' = 인스타 추출기, 'all' = 묶음(둘 다).
-- 기존 행은 전부 스레드 이용권. 확장은 자기 제품이나 'all' 행만 PRO로 본다 (src/core/auth.ts forThisProduct).
-- 주의: 0.1.1 이하 스레드 추출기는 이 열을 모른다 → 'instagram' 행도 스레드 PRO로 보인다.
--       인스타 이용권을 팔기 전에 스레드 추출기 0.1.2(제품 구분 포함)를 먼저 배포할 것.
alter table public.licenses add column if not exists product text not null default 'threads';
alter table public.licenses drop constraint if exists licenses_product_check;
alter table public.licenses add constraint licenses_product_check check (product in ('threads', 'instagram', 'all'));

-- 사용 예: 인스타 평생 / 묶음 평생
-- insert into public.licenses (email, source, order_no, product) values ('buyer@example.com', '그로블 인스타 평생', 'GRB-2001', 'instagram');
-- insert into public.licenses (email, source, order_no, product) values ('buyer@example.com', '그로블 묶음 평생', 'GRB-2002', 'all');
