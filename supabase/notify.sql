-- おみせ帖：通知（iPhone のホーム画面アプリに届く）
-- Supabase の SQL Editor に貼り付けて「Run」。何度実行しても大丈夫です。

-- 通知の宛先（端末ごと）
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
drop policy if exists "own subs" on public.push_subs;
create policy "own subs" on public.push_subs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_subs to authenticated;

-- 通知を送るための鍵（サーバーの関数が最初に自分で作って ここにしまう。アプリからは見えない）
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;

grant usage on schema public to service_role;
grant select, delete on public.push_subs to service_role;
grant select, insert on public.push_keys to service_role;
grant select on public.places, public.visits, public.profiles, public.recommendations to service_role;

-- お店・訪問記録・おすすめが増えたら 通知係を呼ぶ
create or replace function public.gohan_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare body jsonb;
begin
  if tg_table_name = 'recommendations' then
    body := jsonb_build_object('action', 'event', 'type', 'recs');
  else
    body := jsonb_build_object('action', 'event', 'type', tg_table_name, 'id', new.id);
  end if;
  perform net.http_post(
    url := 'https://fmliuxiqpvwvxchfdtww.supabase.co/functions/v1/notify',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := body,
    timeout_milliseconds := 10000
  );
  return null;
end $$;

drop trigger if exists places_notify on public.places;
create trigger places_notify after insert on public.places
  for each row execute function public.gohan_notify();
drop trigger if exists visits_notify on public.visits;
create trigger visits_notify after insert on public.visits
  for each row execute function public.gohan_notify();
-- おすすめは5軒まとめて入るので 1回の追加につき1通だけ
drop trigger if exists recs_notify on public.recommendations;
create trigger recs_notify after insert on public.recommendations
  for each statement execute function public.gohan_notify();
