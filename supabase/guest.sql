-- おみせ帖：家族用のゲストリンク（見る・お店を追加する）
-- Supabase の SQL Editor に貼り付けて「Run」。何度実行しても大丈夫です。

-- リンクの鍵（いつも1つだけ。レシピ帖の鍵とは別）。作り直すと古いリンクは使えなくなる
-- 中身を渡すのは サーバーの関数 find-place の guest- だけ。ゲストは この表もお店の表も 直接は読めない
create table if not exists public.omise_guest (
  id smallint primary key default 1 check (id = 1),
  token text not null check (token ~ '^[0-9a-f]{64}$'),
  day date not null default current_date,   -- 検索の回数を数えている日
  uses int not null default 0,              -- その日の検索の回数
  created_at timestamptz not null default now()
);
alter table public.omise_guest enable row level security;
drop policy if exists "two of us" on public.omise_guest;
create policy "two of us" on public.omise_guest for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.omise_guest to authenticated;
revoke all on public.omise_guest from anon;
grant select, update on public.omise_guest to service_role;

-- ゲストが追加したお店：追加した人の名前（ふたりが追加したお店は空）
alter table public.places add column if not exists guest_by text;
grant select, insert, update, delete on public.places to service_role;
grant select on public.visits to service_role;
