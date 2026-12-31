-- 実家の帖：毎朝、おすすめの在庫が減っていたら足す（日本時間 7:10 ごろ）
-- books.sql を実行し、Edge Function「jikka-recs」（Verify JWT はオンのままで大丈夫。公開キーを添えて呼ぶ）を入れたあとに「Run」。何度実行しても大丈夫です。
insert into public.app_secrets (name, value)
  values ('jikka-cron', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (name) do nothing;
do $$ begin perform cron.unschedule('jikka-recs-daily'); exception when others then null; end $$;
select cron.schedule(
  'jikka-recs-daily', '10 22 * * *',
  $$ select net.http_post(
       url := 'https://fmliuxiqpvwvxchfdtww.supabase.co/functions/v1/jikka-recs',
       headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_UPxY7gVOFvRrB4QUnDhbIQ_o8BQhsPI', 'x-cron-key', (select value from public.app_secrets where name = 'jikka-cron')),
       body := '{"action":"daily"}'::jsonb, timeout_milliseconds := 120000) $$
);
