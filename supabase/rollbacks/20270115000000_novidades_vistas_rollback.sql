-- Tira o registro das novidades vistas. Apaga só a lista de quem viu o quê; a janela volta a
-- abrir uma vez para cada pessoa (e o site passa a guardar no navegador).
BEGIN;
DROP FUNCTION IF EXISTS public.mark_news_seen(text[]);
DROP FUNCTION IF EXISTS public.my_seen_news();
DROP TABLE IF EXISTS public.news_seen;
COMMIT;

NOTIFY pgrst, 'reload schema';
