drop function if exists public.game_library_remove(text);
drop function if exists public.game_library_set(text, text, text, text, boolean);
drop function if exists public.game_library_list();
drop table if exists public.game_library;
notify pgrst, 'reload schema';
