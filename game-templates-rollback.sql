-- تراجع 5ب: يحذف مكتبة القوالب (الجدول وكل القوالب المحفوظة فيه ودوالها) نهائياً وبلا نسخة احتياطية. لا يمسّ أي جدول آخر.
drop function if exists public.game_template_list();
drop function if exists public.game_template_save(uuid, text, text, text[], text, jsonb, text);
drop function if exists public.game_template_delete(uuid);
drop table if exists public.game_templates;
