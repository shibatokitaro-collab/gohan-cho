-- 営業記録（taxi）：音声入力の1日の回数の上限。SQL Editor に貼り付けて「Run」。何度実行しても大丈夫です。既存の表には触りません。
-- 声も文字も保存しない。残るのは日ごとの回数だけ。
begin;
create table if not exists public.taxi_voice (day date primary key, n integer not null default 0);
alter table public.taxi_voice enable row level security;
revoke all on public.taxi_voice from public, anon, authenticated;

-- 1回使うたびに数え、300回を超えたら false
create or replace function public.taxi_voice_hit() returns boolean
language plpgsql security definer set search_path = '' as $$
declare c integer;
begin
  insert into public.taxi_voice as v (day, n) values ((now() at time zone 'Asia/Tokyo')::date, 1)
    on conflict (day) do update set n = v.n + 1 returning v.n into c;
  return c <= 300;
end $$;
revoke all on function public.taxi_voice_hit() from public, anon, authenticated;
grant execute on function public.taxi_voice_hit() to service_role;
notify pgrst, 'reload schema';
commit;
