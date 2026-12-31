-- 実家の帖：「自分たちが行きたい」と「お客様へのご案内」を別々に育てる
-- books.sql のあとに SQL Editor で「Run」。何度実行しても大丈夫です。
begin;
alter table public.book_places add column if not exists guest text check (guest in ('yes','no'));          -- yes：ご案内リスト no：ご案内に出さない null：まだ決めていない
alter table public.book_places add column if not exists guided smallint not null default 0;                -- お客様を実際に案内した回数
alter table public.book_places drop column if exists guest_good;   -- 公開前に作って使わなかった欄（中身は空）
alter table public.book_places drop column if exists guest_bad;
alter table public.book_places add column if not exists kind text check (kind in ('hidden','classic'));    -- hidden：知る人ぞ知る classic：京都の定番
alter table public.book_places add column if not exists fit text check (fit in ('own','guest','both'));    -- おすすめ係の見立て：どちら向きか
alter table public.books add column if not exists taste_own text check (length(taste_own) <= 400);         -- 自分たちの好み
alter table public.books add column if not exists taste_guest text check (length(taste_guest) <= 400);     -- ご案内の好み
grant update (taste_own, taste_guest) on public.books to authenticated;   -- 書けるのは can_edit の人だけ（books の「home」の決まり）
notify pgrst, 'reload schema';
commit;
