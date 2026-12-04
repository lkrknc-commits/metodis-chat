-- statuses tablosunu Realtime yayınına ekle (Durum anlık aksın)
do $$
begin
  begin
    alter publication supabase_realtime add table public.statuses;
  exception when duplicate_object then null;
  end;
end $$;

-- kontrol
select schemaname, tablename
  from pg_publication_tables
 where pubname = 'supabase_realtime' and schemaname='public';
