-- 丸の内昼めし帖 初期設定（おみせ帖と同じ Supabase に足す）
-- SQL Editor にすべて貼り付けて「Run」。何度実行しても壊れません。
-- 記録は 入れた本人だけが見られる（おみせ帖の「ふたりとも見られる」とは別）

create table if not exists public.lunch_shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text not null default 'その他',
  place text,                                   -- ビル名・階
  genre text,
  kind text not null default 'その他',          -- 麺・魚・カレー など（続きすぎを避けるため）
  price int,                                    -- 昼のめやす（円）。2,000円を超えたら贅沢
  price_note text,
  indoor text check (indoor in ('yes','maybe','no')),
  takeout text not null default 'none' check (takeout in ('none','both','only')),
  walk_min smallint check (walk_min between 1 and 120),   -- 自分で測った片道（あれば優先）
  small boolean not null default false,         -- 3人だと入りにくい
  lat double precision, lng double precision, address text,
  hours text, closed_days smallint[],
  url text, gmaps_url text,
  photo_url text, looked_at timestamptz,        -- Google の写真と、最後に調べた日時
  memo text,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.lunch_logs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.lunch_shops(id) on delete cascade,
  ate_on date not null,
  left_at smallint,                             -- 出た時刻（0時からの分）
  people smallint not null default 2,
  togo boolean not null default false,
  wait_min smallint,
  verdict text check (verdict in ('again','ok','no')),
  photo text,                                   -- photos バケットの lunch/ の下
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists lunch_logs_day_idx on public.lunch_logs(created_by, ate_on desc);

do $$ declare t text; begin
  foreach t in array array['lunch_shops','lunch_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "only me" on public.%I', t);
    execute format('create policy "only me" on public.%I for all to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid())', t);
  end loop;
end $$;
revoke all on public.lunch_shops, public.lunch_logs from anon;
grant select, insert, update, delete on public.lunch_shops, public.lunch_logs to authenticated;

-- v0.2：点数・写真を何枚でも・食べた時刻・食べたもの・ひとこと
alter table public.lunch_logs add column if not exists score smallint check (score between 0 and 100);
alter table public.lunch_logs add column if not exists ate_at smallint;                       -- 食べた時刻（0時からの分。写真の撮影時刻など）
alter table public.lunch_logs add column if not exists photos text[] not null default '{}';   -- photos バケットの lunch/ の下。小さい版は 名前-s.jpg
alter table public.lunch_logs add column if not exists dishes text[];
alter table public.lunch_logs add column if not exists comment text;
update public.lunch_logs set photos = array[photo] where photo is not null and photos = '{}';
