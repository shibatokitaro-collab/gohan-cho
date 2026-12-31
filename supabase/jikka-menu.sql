-- 実家の帖：お店の予算と 代表的なメニュー（jikka-recs の menu が書く）。足すだけで、いまのデータは変わらない
alter table public.book_places add column if not exists budget text;          -- Google の価格帯「1,000〜2,000円」
alter table public.book_places add column if not exists menu jsonb;           -- 口コミに出てくる料理 [{ n: 料理名, p: 値段（書かれていたときだけ） }]
alter table public.book_places add column if not exists menu_at timestamptz;  -- 調べた日（null：まだ）
