-- おみせ帖：実家の帖（家族ごとに分かれた帖）と、ふたりの記録の鍵かけ
-- Supabase の SQL Editor に貼り付けて「Run」。何度実行しても大丈夫です。
-- 【順番が大事】家族のログインを作る「前」に実行する。
--   いまの表は「ログインした人は全部見られる」作りなので、先に家族のログインを作ると ふたりの記録が見えてしまう。

begin;

-- ========== 1. ふたりの記録は ふたりだけ ==========
create table if not exists public.duo_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.duo_members enable row level security;   -- 決まりを作らない＝アプリからは読めない
revoke all on public.duo_members from anon, authenticated;

-- 最初の1回だけ：いまあるログインを「ふたり」として登録する。2人ちょうどでなければ 全部やめる
do $$
declare n int;
begin
  if not exists (select 1 from public.duo_members) then
    select count(*) into n from auth.users;
    if n <> 2 then
      raise exception 'ログインが % 人います（2人のはず）。何も変えずに止めました。', n;
    end if;
    insert into public.duo_members select id from auth.users;
  end if;
end $$;

create or replace function public.is_duo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.duo_members where user_id = auth.uid())
$$;
revoke all on function public.is_duo() from public, anon;
grant execute on function public.is_duo() to authenticated, service_role;

-- 「two of us」の決まりがある表すべてに「ふたりだけ」を重ねる（おみせ帖・レシピ帖・家族用リンク）
-- restrictive なので、前の SQL をもう一度実行しても この鍵は外れない
do $$
declare r record;
begin
  for r in select distinct tablename from pg_policies where schemaname = 'public' and policyname = 'two of us' loop
    execute format('drop policy if exists "duo only" on public.%I', r.tablename);
    execute format('create policy "duo only" on public.%I as restrictive for all to authenticated using ((select public.is_duo())) with check ((select public.is_duo()))', r.tablename);
  end loop;
end $$;
-- 通知の宛先も ふたりだけ（家族の端末に ふたりの通知が届かないように）
drop policy if exists "duo only" on public.push_subs;
create policy "duo only" on public.push_subs as restrictive for all to authenticated
  using ((select public.is_duo())) with check ((select public.is_duo()));
-- 写真
drop policy if exists "duo only photos" on storage.objects;
create policy "duo only photos" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'photos' or (select public.is_duo()))
  with check (bucket_id <> 'photos' or (select public.is_duo()));

-- ========== 2. 帖とメンバー ==========
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  recs_on boolean not null default true,                   -- 毎朝のおすすめを届けるか
  home_lat double precision, home_lng double precision,    -- 自転車・車の距離のもと（メンバーだけが見られる）
  created_at timestamptz not null default now()
);
create table if not exists public.book_members (
  book_id uuid not null references public.books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default '',                          -- お父さん・お母さん など
  can_edit boolean not null default true,                  -- false：見るだけ（ふたり）
  primary key (book_id, user_id)
);

create or replace function public.book_role(b uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when can_edit then 'edit' else 'view' end
  from public.book_members where book_id = b and user_id = auth.uid()
$$;
revoke all on function public.book_role(uuid) from public, anon;
grant execute on function public.book_role(uuid) to authenticated;

create table if not exists public.book_places (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  lat double precision, lng double precision,
  address text, genre text, hours text,
  closed_days smallint[] not null default '{}',
  gmaps_url text, photo_url text, photo_by text,
  status text not null default 'want' check (status in ('want','went','pool','new','skipped')),   -- pool：お客様用の候補 new：届いたおすすめ skipped：見送った
  score smallint check (score between 0 and 100),
  parking text check (parking in ('yes','near','no')),
  parking_memo text,
  pitch text,                                              -- お客様に伝えるひとこと
  reserve boolean not null default false,                  -- 要予約
  source text check (source in ('instagram','google','own')),
  via text, ref_url text,                                  -- 紹介した人と 元の投稿
  reason text, batch text,                                 -- おすすめの理由と 届き方（daily / auto / more）
  dish text,                                               -- 口コミから見た看板メニュー（写真に写っている料理）
  rating numeric(2,1), rating_count int,                   -- Google の評価
  tabelog_score numeric(3,2), tabelog_url text,            -- 食べログ（url が '' なら 探したが見つからなかった）
  photo_food boolean,                                      -- 料理の写真か（null：まだ選んでいない）
  memo text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, book_id)
);
-- 閉店していないかを 毎朝少しずつ確かめるための項目（jikka-recs の daily が書く）
alter table public.book_places add column if not exists place_id text;           -- Google のお店の番号
alter table public.book_places add column if not exists biz text check (biz in ('open','temp','closed'));   -- temp：しばらく休業 closed：閉店
alter table public.book_places add column if not exists checked_at timestamptz;
alter table public.book_places add column if not exists phone text;
create table if not exists public.book_visits (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null,
  place_id uuid not null,
  visited_on date,
  score smallint check (score between 0 and 100),
  comment text,
  photos text[] not null default '{}',                      -- book-photos バケットのパス
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (place_id, book_id) references public.book_places(id, book_id) on delete cascade   -- 別の帖のお店には記録できない
);
create index if not exists book_places_book_idx on public.book_places(book_id);
create index if not exists book_visits_place_idx on public.book_visits(place_id);
create index if not exists book_visits_book_idx on public.book_visits(book_id);

drop trigger if exists book_places_touch on public.book_places;
create trigger book_places_touch before update on public.book_places
  for each row execute function public.touch_updated_at();

-- 見る：その帖のメンバー ／ 書く：can_edit の人だけ。メンバーの出し入れは この画面（SQL）からだけ
alter table public.books enable row level security;
alter table public.book_members enable row level security;
alter table public.book_places enable row level security;
alter table public.book_visits enable row level security;
revoke all on public.books, public.book_members, public.book_places, public.book_visits from anon, authenticated;
grant select on public.books, public.book_members to authenticated;
grant update (home_lat, home_lng) on public.books to authenticated;
grant select, insert, update, delete on public.book_places, public.book_visits to authenticated;

-- おすすめ係（jikka-recs）が読み書きするため
grant select on public.books to service_role;
grant select, insert, update on public.book_places to service_role;

drop policy if exists "see" on public.books;
create policy "see" on public.books for select to authenticated using (public.book_role(id) is not null);
drop policy if exists "home" on public.books;
create policy "home" on public.books for update to authenticated using (public.book_role(id) = 'edit') with check (public.book_role(id) = 'edit');
drop policy if exists "see" on public.book_members;
create policy "see" on public.book_members for select to authenticated using (public.book_role(book_id) is not null);
do $$
declare t text;
begin
  foreach t in array array['book_places','book_visits'] loop
    execute format('drop policy if exists "see" on public.%I', t);
    execute format('create policy "see" on public.%I for select to authenticated using (public.book_role(book_id) is not null)', t);
    execute format('drop policy if exists "add" on public.%I', t);
    execute format('create policy "add" on public.%I for insert to authenticated with check (public.book_role(book_id) = ''edit'' and created_by = auth.uid())', t);
    execute format('drop policy if exists "fix" on public.%I', t);
    execute format('create policy "fix" on public.%I for update to authenticated using (public.book_role(book_id) = ''edit'') with check (public.book_role(book_id) = ''edit'')', t);
    execute format('drop policy if exists "del" on public.%I', t);
    execute format('create policy "del" on public.%I for delete to authenticated using (public.book_role(book_id) = ''edit'')', t);
  end loop;
end $$;

-- 家族の写真（ふたりの photos とは別の置き場所。パスの先頭が帖の id）
insert into storage.buckets (id, name, public) values ('book-photos', 'book-photos', false) on conflict (id) do nothing;
drop policy if exists "book photos see" on storage.objects;
create policy "book photos see" on storage.objects for select to authenticated
  using (bucket_id = 'book-photos' and exists (select 1 from public.book_members m where m.book_id::text = split_part(name, '/', 1) and m.user_id = auth.uid()));
drop policy if exists "book photos add" on storage.objects;
create policy "book photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'book-photos' and exists (select 1 from public.book_members m where m.book_id::text = split_part(name, '/', 1) and m.user_id = auth.uid() and m.can_edit));
drop policy if exists "book photos del" on storage.objects;
create policy "book photos del" on storage.objects for delete to authenticated
  using (bucket_id = 'book-photos' and exists (select 1 from public.book_members m where m.book_id::text = split_part(name, '/', 1) and m.user_id = auth.uid() and m.can_edit));

-- ========== 3. 実家の帖を作り、ふたりは「見るだけ」で入れる ==========
insert into public.books (name) values ('実家') on conflict (name) do nothing;
insert into public.book_members (book_id, user_id, label, can_edit)
  select b.id, d.user_id, '', false from public.books b cross join public.duo_members d where b.name = '実家'
  on conflict do nothing;

commit;

-- ========== 4. 家族のログインを作ったあとに（1人ずつ。メールアドレスを書きかえて実行） ==========
-- insert into public.book_members (book_id, user_id, label)
--   select b.id, u.id, 'お父さん' from public.books b, auth.users u where b.name = '実家' and u.email = 'ここにメールアドレス';
-- 妹さんに別の帖を作るとき： insert into public.books (name) values ('妹'); のあと、上と同じように入れる
