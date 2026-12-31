-- 実家の帖：お父さん・お母さん用のリンク（URL を開くだけで使える。ログイン画面なし）
-- books.sql のあとに SQL Editor で「Run」。何度実行しても大丈夫です。リンクを作るのは おみせ帖の設定から（jikka-recs の invite）
begin;
create table if not exists public.book_links (
  book_id uuid not null references public.books(id) on delete cascade,
  label text not null check (length(label) between 1 and 10),
  user_id uuid not null unique references auth.users(id) on delete cascade,   -- リンクごとに1人分のログインを裏で持つ
  token text unique check (token ~ '^[0-9a-f]{64}$'),                          -- null：やめたリンク
  used_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (book_id, label)
);
alter table public.book_links enable row level security;
revoke all on public.book_links from anon, authenticated;
grant select on public.book_links to authenticated;
drop policy if exists "duo see" on public.book_links;
create policy "duo see" on public.book_links for select to authenticated using ((select public.is_duo()));   -- 見られるのは ふたりだけ。書くのはサーバーだけ
grant select, insert, update, delete on public.book_links to service_role;
grant select, insert, update, delete on public.book_members to service_role;

-- 作り直す・やめるときに、前のリンクで入っている端末を外す（ふたりのログインには効かない）
create or replace function public.jikka_kick(u uuid) returns void
language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = u and not exists (select 1 from public.duo_members d where d.user_id = u)
$$;
revoke all on function public.jikka_kick(uuid) from public, anon, authenticated;
grant execute on function public.jikka_kick(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
