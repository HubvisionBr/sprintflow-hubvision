-- Desfaz 20270111000000_aviso_do_semanal.sql (apaga só os avisos do semanal).
DELETE FROM public.notifications WHERE type = 'weekly_ready';
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('impediment_person', 'demand_assigned', 'linked_task', 'impediment_resolved', 'planning_week', 'planning_task', 'inbox_assigned', 'qa_testing', 'qa_approved', 'qa_rejected', 'task_top', 'manager_request'));
