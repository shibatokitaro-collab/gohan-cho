-- おみせ帖：食べログのスコアとリンク（tabelog_url が '' のときは「探したが見つからなかった」）
alter table public.places          add column if not exists tabelog_score numeric(3,2), add column if not exists tabelog_url text;
alter table public.recommendations add column if not exists tabelog_score numeric(3,2), add column if not exists tabelog_url text;
