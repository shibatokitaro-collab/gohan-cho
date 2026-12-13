-- ごはん帖：好きな人が行ったお店（YouTube の新しい動画から拾う）
-- Supabase の SQL Editor に貼り付けて「Run」。何度実行しても大丈夫です。

-- 紹介してくれた人と その動画や投稿へのリンク
alter table public.recommendations add column if not exists via text;
alter table public.recommendations add column if not exists ref_url text;
alter table public.places add column if not exists via text;
alter table public.places add column if not exists ref_url text;

-- お店の写真（Google の写真1枚と 撮った人の名前）
alter table public.recommendations add column if not exists photo_url text;
alter table public.recommendations add column if not exists photo_by text;
alter table public.places add column if not exists photo_url text;
alter table public.places add column if not exists photo_by text;

-- もう見た動画（同じ動画を何度も見ないため。サーバーの関数だけが使う）
create table if not exists public.creator_videos (
  video_id text primary key,
  creator text,
  title text,
  status text not null default 'done',   -- done：見た / skip：食べ物と関係なさそう / error：見られなかった
  found int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.creator_videos enable row level security;
grant select, insert, update on public.creator_videos to service_role;

-- 2時間おきに新しい動画をチェック（1回に1本だけ見る）
do $$ begin perform cron.unschedule('gohan-creators'); exception when others then null; end $$;
select cron.schedule(
  'gohan-creators',
  '17 */2 * * *',
  $$ select net.http_post(
       url := 'https://fmliuxiqpvwvxchfdtww.supabase.co/functions/v1/recommend',
       headers := '{"Content-Type":"application/json"}'::jsonb,
       body := '{"action":"creators"}'::jsonb,
       timeout_milliseconds := 150000
     ) $$
);
