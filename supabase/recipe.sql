-- レシピ帖 初期設定（おみせ帖と同じ Supabase に足す）
-- Supabase の SQL Editor にこのファイルの中身をすべて貼り付けて「Run」を押してください。
-- 何度実行しても壊れないように書いてあります。

-- レシピ
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  status text not null default 'want' check (status in ('inbox','want','made','skipped')),
                                                         -- inbox：おすすめ（まだ選んでいない） want：作りたい made：作った skipped：見送った
  source text,                                           -- youtube / instagram / web / own / ai
  source_url text,
  creator text,                                          -- だれウマ、リュウジなど
  video_id text,
  thumb_url text,
  servings text,                                         -- 2人分 など
  minutes int,
  ingredients jsonb not null default '[]',               -- [{name, qty, group}]
  steps jsonb not null default '[]',                     -- ["手順1", "手順2", …]
  tips text,                                             -- コツ
  tags text[] not null default '{}',
  why text,                                              -- 候補に入った理由（「おざみが食べてた」など）
  again boolean not null default false,                  -- また作りたい
  score smallint check (score between 0 and 100),        -- 最新の点数（作った記録から更新）
  hall_at timestamptz,                                   -- 殿堂入りした日時
  memo text,
  found_by uuid references auth.users(id),
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 作った記録
create table if not exists public.cooks (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  cooked_on date not null default current_date,
  score smallint check (score between 0 and 100),
  comment text,
  arrange text,                                          -- 変えたところ（アレンジ）
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 写真（おみせ帖と同じ photos バケットの recipes/ の下）
create table if not exists public.recipe_photos (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  cook_id uuid references public.cooks(id) on delete cascade,
  path text not null,
  width int,
  height int,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

-- 家にあるもの
create table if not exists public.pantry (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

-- AI への相談（recipe_id が空なら レシピに関係ない相談）
create table if not exists public.recipe_chats (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid references public.recipes(id) on delete cascade,
  role text not null check (role in ('user','ai')),
  text text not null,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

-- もう見た動画（サーバーの関数だけが使う）
create table if not exists public.recipe_videos (
  video_id text primary key,
  creator text,
  title text,
  status text not null default 'done',                   -- done / skip / error
  found int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists cooks_recipe_idx on public.cooks(recipe_id);
create index if not exists rphotos_recipe_idx on public.recipe_photos(recipe_id);
create index if not exists rchats_recipe_idx on public.recipe_chats(recipe_id, created_at);

-- 更新日時（touch_updated_at はおみせ帖の setup.sql で作ったもの）
drop trigger if exists recipes_touch on public.recipes;
create trigger recipes_touch before update on public.recipes
  for each row execute function public.touch_updated_at();
drop trigger if exists cooks_touch on public.cooks;
create trigger cooks_touch before update on public.cooks
  for each row execute function public.touch_updated_at();

-- 読み上げ用の読みがな（料理モードで AI に作ってもらったものを保存）
alter table public.recipes add column if not exists yomi jsonb;
-- 手順ごとの動画の場面（秒）と、AI が描いた手順の絵
alter table public.recipes add column if not exists step_times jsonb;
alter table public.recipes add column if not exists step_images jsonb;

-- アクセス権（ログインした2人だけ）
do $$
declare t text;
begin
  foreach t in array array['recipes','cooks','recipe_photos','pantry','recipe_chats'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "two of us" on public.%I', t);
    execute format('create policy "two of us" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
alter table public.recipe_videos enable row level security;

grant select, insert, update, delete on public.recipes, public.cooks, public.recipe_photos, public.pantry, public.recipe_chats to authenticated;
revoke all on public.recipes, public.cooks, public.recipe_photos, public.pantry, public.recipe_chats, public.recipe_videos from anon;
grant select, insert, update on public.recipes, public.recipe_videos to service_role;
grant select on public.pantry, public.cooks to service_role;

-- おすすめ係が「最近なにを食べたか」（おみせ帖の外食の記録）も見られるようにする
grant select on public.visits, public.places to service_role;

-- 相手の更新をすぐ反映
do $$
begin
  begin alter publication supabase_realtime add table public.recipes; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.cooks; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.pantry; exception when duplicate_object then null; end;
end $$;

-- 買い物リスト（ふたりで共有）
create table if not exists public.shopping (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  qty text,
  done boolean not null default false,
  recipe_id uuid references public.recipes(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.shopping enable row level security;
drop policy if exists "two of us" on public.shopping;
create policy "two of us" on public.shopping for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.shopping to authenticated;
revoke all on public.shopping from anon;
do $$ begin alter publication supabase_realtime add table public.shopping; exception when duplicate_object then null; end $$;

-- 予約実行の合言葉（外から勝手に動かされないように。値はここで乱数から作り、サーバーだけが読める）
create table if not exists public.app_secrets (name text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
grant select on public.app_secrets to service_role;
insert into public.app_secrets (name, value)
  values ('recipe-cron', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (name) do nothing;

-- ゲスト用リンクの鍵（いつも1つだけ。作り直すと古いリンクは使えなくなり、消すと誰も見られなくなる）
-- 中身を渡すのは サーバーの関数 recipe-ai の guest だけ。ゲストは この表もレシピの表も 直接は読めない
create table if not exists public.guest_link (
  id smallint primary key default 1 check (id = 1),
  token text not null check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.guest_link enable row level security;
drop policy if exists "two of us" on public.guest_link;
create policy "two of us" on public.guest_link for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.guest_link to authenticated;
revoke all on public.guest_link from anon;
grant select on public.guest_link, public.recipe_photos to service_role;

-- おすすめ探し：3時間おきに1本だけ動画を見てレシピにする（だれウマの新着は必ず、ほかは好みで選ぶ）
do $$ begin perform cron.unschedule('recipe-creators'); exception when others then null; end $$;
select cron.schedule(
  'recipe-creators',
  '41 */3 * * *',
  $$ select net.http_post(
       url := 'https://fmliuxiqpvwvxchfdtww.supabase.co/functions/v1/recipe-ai',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from public.app_secrets where name = 'recipe-cron')),
       body := '{"action":"creators"}'::jsonb,
       timeout_milliseconds := 150000
     ) $$
);

-- サムネに使うもの（'video' か 完成写真の path。空なら いちばん新しい完成写真）
alter table public.recipes add column if not exists cover text;

-- 食べたいレベル（まだ作っていないレシピに ひとりずつ星1〜5）。{ ユーザーid: 星 }
alter table public.recipes add column if not exists want_stars jsonb;

-- 作った日を覚えていない記録は日付なし
alter table public.cooks alter column cooked_on drop not null;

-- ChatGPT で描いたサムネの絵（photos バケットの path）
alter table public.recipes add column if not exists art_cover text;
