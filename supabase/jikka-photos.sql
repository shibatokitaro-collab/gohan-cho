-- 実家の帖：写真がまだないお店の分を、だれも開いていなくても 裏でそろえる
-- photo_at：Google の写真を裏で取りに行った日（null：まだ）。ひと月に取った数を数えるのにも使う
alter table public.book_places add column if not exists photo_at timestamptz;
do $$ begin perform cron.unschedule('jikka-photos'); exception when others then null; end $$;
-- 5分ごと。まだのお店がなければ すぐ終わる（Google も呼ばない）
select cron.schedule('jikka-photos', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://fmliuxiqpvwvxchfdtww.supabase.co/functions/v1/jikka-recs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_UPxY7gVOFvRrB4QUnDhbIQ_o8BQhsPI', 'x-cron-key', (select value from public.app_secrets where name = 'jikka-cron')),
    body := '{"action":"photos"}'::jsonb, timeout_milliseconds := 120000)
  where exists (select 1 from public.book_places where photo_url is null and photo_at is null and photo_food is null and place_id is not null and status <> 'skipped') $$);
