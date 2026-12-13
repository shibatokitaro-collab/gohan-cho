-- ごはん帖 初期設定
-- Supabase の SQL Editor にこのファイルの中身をすべて貼り付けて「Run」を押してください。
-- 何度実行しても壊れないように書いてあります。

-- ========== テーブル ==========

-- 2人のプロフィール（表示名）
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

-- お店
create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lat double precision,
  lng double precision,
  address text,
  genre text,
  budget smallint check (budget between 1 and 4),        -- 1:〜1,500円 2:〜3,000円 3:〜5,000円 4:それ以上
  hours text,                                            -- 営業時間メモ
  closed_days smallint[] not null default '{}',          -- 定休日 0=日〜6=土
  reservation text check (reservation in ('none','recommended','required')),
  tags text[] not null default '{}',
  url text,                                              -- 食べログ・Instagram・公式など
  gmaps_url text,                                        -- Googleマップのお店ページ
  status text not null default 'want' check (status in ('want','went')),
  want_level smallint check (want_level between 1 and 3),
  again boolean not null default false,                  -- また行きたい
  score smallint check (score between 0 and 100),        -- 最新の点数（訪問記録から更新）
  found_by uuid references auth.users(id),
  memo text,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 訪問記録
create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places(id) on delete cascade,
  visited_on date not null default current_date,
  score smallint check (score between 0 and 100),
  dishes text[] not null default '{}',
  comment text,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 写真
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid references public.visits(id) on delete cascade,
  place_id uuid not null references public.places(id) on delete cascade,
  path text not null,                                    -- Storage の photos バケット内のパス
  width int,
  height int,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

-- 今週のおすすめ
create table if not exists public.recommendations (
  id uuid primary key default gen_random_uuid(),
  week_of date not null,
  name text not null,
  area text,
  address text,
  lat double precision,
  lng double precision,
  genre text,
  budget smallint,
  reason text,                                           -- なぜふたりに合うか
  source text,                                           -- 新規オープン、メディア特集など
  url text,
  status text not null default 'new' check (status in ('new','added','skipped')),
  place_id uuid references public.places(id) on delete set null,
  created_at timestamptz not null default now()
);

-- おすすめの届き方（daily：毎朝の自動 / more：「もっと探す」）
alter table public.recommendations add column if not exists batch text;
create index if not exists recs_created_idx on public.recommendations(created_at);

-- ひとちゃん百名店（認定した日時。null なら未認定）
alter table public.places add column if not exists hall_at timestamptz;

create index if not exists visits_place_idx on public.visits(place_id);
create index if not exists photos_place_idx on public.photos(place_id);
create index if not exists photos_visit_idx on public.photos(visit_id);
create index if not exists recs_week_idx on public.recommendations(week_of);

-- ========== 更新日時の自動更新 ==========
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists places_touch on public.places;
create trigger places_touch before update on public.places
  for each row execute function public.touch_updated_at();
drop trigger if exists visits_touch on public.visits;
create trigger visits_touch before update on public.visits
  for each row execute function public.touch_updated_at();

-- ========== アクセス権（ログインした人＝2人だけ） ==========
-- 新規登録はダッシュボードでオフにするので、ログインできるのは作成した2人だけです。
do $$
declare t text;
begin
  foreach t in array array['profiles','places','visits','photos','recommendations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "two of us" on public.%I', t);
    execute format('create policy "two of us" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- アプリ（ログインした2人）から表を読み書きできるようにする
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- ========== 写真の保存場所 ==========
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;

drop policy if exists "two of us photos" on storage.objects;
create policy "two of us photos" on storage.objects
  for all to authenticated
  using (bucket_id = 'photos')
  with check (bucket_id = 'photos');

-- ========== 相手の更新をすぐ反映（リアルタイム） ==========
do $$
begin
  begin alter publication supabase_realtime add table public.places; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.visits; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.recommendations; exception when duplicate_object then null; end;
end $$;

-- おすすめ係（サーバーの関数）がお店とおすすめを読み書きできるようにする
grant usage on schema public to service_role;
grant select on public.places to service_role;
grant select, insert, update on public.recommendations to service_role;
