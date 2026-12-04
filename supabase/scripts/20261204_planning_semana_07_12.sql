-- Planning: passa o planning de hoje para a semana 07/12 a 11/12 e apaga os plannings de teste.
-- Rodar UMA vez no SQL Editor do Supabase (tudo ou nada: se algo falhar, nada muda).
--
-- Antes:  30/11 a 04/12 = planning de hoje (em preparação, 16 atividades + transcrição)
--         07/12 a 11/12 = teste (fechado)  · 14/12 a 18/12 = teste (em andamento)
-- Depois: 07/12 a 11/12 = planning de hoje, com as atividades, a transcrição e a pauta.
--         A SF-98 "Adicionar aba e edição de perfil no SprintFlow" volta para o backlog do SprintFlow.

BEGIN;

-- 1. SF-98 sai da sprint de teste e volta ao backlog (apagar a sprint apagaria a tarefa junto).
SELECT set_config('sprintflow.reason', 'Limpeza dos plannings de teste: tarefa volta para o backlog.', true);
UPDATE public.roadmap_items
   SET sprint_id = NULL
 WHERE id = '66dcf806-72a0-4331-a994-8e91936a48c9';
SELECT set_config('sprintflow.reason', '', true);

-- Trava: as sprints de teste não podem ter mais nenhuma tarefa.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.roadmap_items
              WHERE sprint_id IN ('6a1793af-d910-44ab-8a2d-4096f6700186', '5b520549-c1e0-40c3-986b-470ac562547e')) THEN
    RAISE EXCEPTION 'Ainda há tarefas nas sprints de teste. Nada foi alterado.';
  END IF;
END $$;

-- 2. Apaga os plannings de teste (atividades, transcrição e resumo deles vão junto).
DELETE FROM public.weekly_plannings
 WHERE id IN ('e7275657-8ae7-4318-a6a6-26bb759e2d0a', 'ca61b696-29e3-40df-9e17-2c018415ec5e');

-- 3. Apaga as sprints de teste "Semana 07/12 a 11/12" e "Semana 14/12 a 18/12".
DELETE FROM public.sprints
 WHERE id IN ('6a1793af-d910-44ab-8a2d-4096f6700186', '5b520549-c1e0-40c3-986b-470ac562547e');

-- 4. O planning de hoje passa para 07/12 a 11/12.
UPDATE public.weekly_plannings
   SET week_start = DATE '2026-12-07',
       week_end   = DATE '2026-12-11'
 WHERE id = '0544ebab-ddf1-487e-a07b-05b934c2454a';

COMMIT;

-- Conferência: deve aparecer só uma linha, semana 2026-12-07, "preparing", com 16 atividades.
SELECT p.week_start, p.week_end, p.status,
       (SELECT count(*) FROM public.planning_drafts d WHERE d.planning_id = p.id) AS atividades
  FROM public.weekly_plannings p
 ORDER BY p.week_start;
