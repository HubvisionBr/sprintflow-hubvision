-- Tira as moedas e skins da corrida. ATENÇÃO: apaga saldos, compras e skins de todo mundo.
-- Antes de rodar, guardar uma cópia: SELECT * FROM wallet_ledger, skin_inventory, skin_equipped.
BEGIN;
DROP FUNCTION IF EXISTS public.wallet_adjust(uuid, integer, text);
DROP FUNCTION IF EXISTS public.wallet_equip(text);
DROP FUNCTION IF EXISTS public.wallet_buy(text);
DROP FUNCTION IF EXISTS public.wallet_welcome();
DROP FUNCTION IF EXISTS public.wallet_state();
DROP FUNCTION IF EXISTS public.wallet_close_month(text, jsonb);
DROP FUNCTION IF EXISTS public.wallet_month_extra(timestamptz, timestamptz);
DROP FUNCTION IF EXISTS public.wallet_balance(uuid);
DROP FUNCTION IF EXISTS public.wallet_shop_open(date);
DROP FUNCTION IF EXISTS public.wallet_today();
DROP TABLE IF EXISTS public.skin_equipped;
DROP TABLE IF EXISTS public.skin_inventory;
DROP TABLE IF EXISTS public.wallet_months;
DROP TABLE IF EXISTS public.wallet_ledger;
DROP TABLE IF EXISTS public.race_skins;
COMMIT;

NOTIFY pgrst, 'reload schema';
