drop trigger if exists app_data_cleanup_trg on public.apps;
drop function if exists public.app_data_cleanup();
drop function if exists public.app_data_list(text, text);
drop function if exists public.app_data_save(text, text, bigint, jsonb);
drop function if exists public.app_data_remove(text, text, bigint);
drop table if exists public.app_data;
notify pgrst, 'reload schema';
