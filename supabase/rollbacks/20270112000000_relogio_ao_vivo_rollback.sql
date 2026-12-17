-- Desfaz 20270112000000_relogio_ao_vivo.sql. O site volta a mostrar só "Relógio parado".
DROP FUNCTION IF EXISTS public.live_clocks(boolean);
NOTIFY pgrst, 'reload schema';
