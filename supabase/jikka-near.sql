-- 実家の帖：候補の少ない行き先（清水寺・金閣寺・銀閣寺・二条城）のお店を 1回だけ集める予約
-- 2027年1月1日の朝6時（日本時間）から 4分おきに8回（1回4軒、合わせて32軒まで）。6時50分に 予約そのものを消す
-- jikka-recs の near を呼ぶ。1日40軒・月90軒の上限は そのまま効く
select cron.schedule('jikka-near-once', '0-28/4 21 31 12 *', $$
  with d(i, lat, lng) as (values (0, 34.9949, 135.785), (1, 35.0394, 135.7292), (2, 35.027, 135.7982), (3, 35.0142, 135.7482))
  select net.http_post(
    url := 'https://fmliuxiqpvwvxchfdtww.supabase.co/functions/v1/jikka-recs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_UPxY7gVOFvRrB4QUnDhbIQ_o8BQhsPI', 'x-cron-key', (select value from public.app_secrets where name = 'jikka-cron')),
    body := jsonb_build_object('action', 'near', 'lat', lat, 'lng', lng), timeout_milliseconds := 120000)
  from d where i = (extract(minute from now())::int / 4) % 4 $$);
select cron.schedule('jikka-near-end', '50 21 31 12 *', $$ select cron.unschedule(jobname) from cron.job where jobname in ('jikka-near-once', 'jikka-near-end') $$);
