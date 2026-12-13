-- おみせ帖：毎朝のおすすめ（日本時間 7:00 ごろ）
-- Supabase の SQL Editor に貼り付けて「Run」。何度実行しても大丈夫です。

alter table public.recommendations add column if not exists batch text;
create index if not exists recs_created_idx on public.recommendations(created_at);

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

do $$ begin perform cron.unschedule('gohan-recs-daily'); exception when others then null; end $$;

select cron.schedule(
  'gohan-recs-daily',
  '0 22 * * *',   -- 世界標準時 22:00 = 日本時間 7:00
  $$ select net.http_post(
       url := 'https://fmliuxiqpvwvxchfdtww.supabase.co/functions/v1/recommend',
       headers := '{"Content-Type":"application/json"}'::jsonb,
       body := '{"action":"daily"}'::jsonb,
       timeout_milliseconds := 60000
     ) $$
);

-- おすすめ係（サーバーの関数）がお店とおすすめを読み書きできるようにする
grant usage on schema public to service_role;
grant select on public.places to service_role;
grant select, insert, update on public.recommendations to service_role;
