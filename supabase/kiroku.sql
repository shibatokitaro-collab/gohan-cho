-- おみせ帖：行った日を「覚えていない」にできる／一覧の写真を選べる（cover = 'google' か 写真の path）
alter table public.visits alter column visited_on drop not null;
alter table public.places add column if not exists cover text;
