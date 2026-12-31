-- 営業記録（taxi）：専用リンクを知る端末どうしで記録を共有する
-- Supabase の SQL Editor に貼り付けて「Run」。何度実行しても大丈夫です。既存の表には触りません。
-- 中身は端末で暗号化してから届く。鍵はリンクの # より後ろだけにあり、ここには保存されない。
begin;
create table if not exists public.taxi_sync (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  data text not null check (length(data) < 3000000),
  rev integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.taxi_sync enable row level security;
revoke all on public.taxi_sync from public, anon, authenticated;   -- 直接は読み書きできない。下の2つの関数だけ

create or replace function public.taxi_pull(p_id text, p_rev integer) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('rev', t.rev, 'data', case when t.rev = p_rev then null else t.data end)
  from public.taxi_sync t where t.id = p_id
$$;

-- p_rev は、手元で最後に受け取った版。ほかの端末が先に書いていたら ok=false を返し、上書きしない
create or replace function public.taxi_push(p_id text, p_data text, p_rev integer) returns json
language plpgsql security definer set search_path = '' as $$
declare r integer;
begin
  if p_rev = 0 then
    if (select count(*) from public.taxi_sync) >= 20 then raise exception 'taxi_sync is full'; end if;
    insert into public.taxi_sync (id, data) values (p_id, p_data) on conflict (id) do nothing returning rev into r;
  else
    update public.taxi_sync set data = p_data, rev = rev + 1, updated_at = now() where id = p_id and rev = p_rev returning rev into r;
  end if;
  return json_build_object('ok', r is not null, 'rev', r);
end $$;
revoke all on function public.taxi_pull(text, integer), public.taxi_push(text, text, integer) from public;
grant execute on function public.taxi_pull(text, integer), public.taxi_push(text, text, integer) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
