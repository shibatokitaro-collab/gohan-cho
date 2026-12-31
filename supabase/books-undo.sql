-- 実家の帖を入れたあとに ふたりのアプリがおかしくなったときだけ使う：重ねた鍵を外して前の状態に戻す
-- 【注意】家族のログインを作ったあとは 実行しない（ふたりの記録が家族に見えてしまう）
do $$
declare r record;
begin
  if (select count(*) from auth.users) > 2 then raise exception '家族のログインがあるので止めました'; end if;
  for r in select tablename from pg_policies where schemaname = 'public' and policyname = 'duo only' loop
    execute format('drop policy "duo only" on public.%I', r.tablename);
  end loop;
end $$;
drop policy if exists "duo only photos" on storage.objects;
