-- おみせ帖：行った日を「覚えていない」にできる／一覧の写真を選べる（cover = 'google' か 写真の path）
alter table public.visits alter column visited_on drop not null;
alter table public.places add column if not exists cover text;
-- サムネ：Google の写真が料理か（true 料理 / false 料理の写真なし / null まだ選んでいない）
alter table public.places add column if not exists photo_food boolean;
-- 写真の小さい版（一覧用）のパス
alter table public.photos add column if not exists thumb text;
