-- Checagem ANTES de rodar a migration 20261126000000_onda1_fundacao.sql.
-- Só lê: não altera nada. Uma consulta só, porque o SQL Editor mostra apenas o último
-- resultado. Cada linha é uma checagem; o que conferir está na coluna "esperado".

SELECT ordem, checagem, esperado, resultado FROM (

  SELECT 1 AS ordem,
         'Função validate_roadmap_item (será substituída)' AS checagem,
         'Só as regras de dificuldade, tipo e horas ao concluir' AS esperado,
         pg_get_functiondef('public.validate_roadmap_item'::regproc) AS resultado

  UNION ALL
  SELECT 2,
         'Função validate_roadmap_item_dependency (será substituída)',
         'Auto-dependência, outro projeto, ciclo e saída de "A fazer"',
         pg_get_functiondef('public.validate_roadmap_item_dependency'::regproc)

  UNION ALL
  SELECT 3,
         'Dono das tabelas',
         'postgres nas três (a migration desliga os gatilhos por um instante)',
         string_agg(tablename || ': ' || tableowner, ' · ' ORDER BY tablename)
    FROM pg_tables
   WHERE schemaname = 'public' AND tablename IN ('projects', 'roadmap_items', 'sprints')

  UNION ALL
  SELECT 4,
         'Usuário desta sessão',
         'postgres',
         current_user::text

  UNION ALL
  SELECT 5,
         'pg_cron instalado',
         'pg_cron presente (o job sprint-start-snapshot usa)',
         coalesce(string_agg(extname || ' ' || extversion, ' · '), 'NÃO ENCONTRADO')
    FROM pg_extension WHERE extname IN ('pg_cron', 'pg_net')

  UNION ALL
  SELECT 6,
         'Colunas da Onda 1 já existentes',
         'nenhuma (ou todas, se a migration já rodou antes; pode rodar de novo)',
         coalesce(string_agg(table_name || '.' || column_name, ' · '), 'nenhuma')
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND column_name IN ('task_prefix', 'task_number', 'started_at', 'completed_at', 'status_changed_at',
                         'carry_over_count', 'added_after_sprint_start', 'start_snapshot', 'close_snapshot')

  UNION ALL
  SELECT 7,
         'Volume que será preenchido',
         'informativo',
         format('%s projetos · %s tarefas (%s sem projeto) · %s sprints abertas · %s registros de histórico',
           (SELECT count(*) FROM public.projects),
           (SELECT count(*) FROM public.roadmap_items),
           (SELECT count(*) FROM public.roadmap_items WHERE project_id IS NULL),
           (SELECT count(*) FROM public.sprints WHERE status <> 'completed'),
           (SELECT count(*) FROM public.roadmap_item_activity))

  UNION ALL
  SELECT 8,
         'Em andamento com dependência aberta',
         'informativo: estas não poderão ir para "Concluído" antes da dependência (regra nova)',
         coalesce(string_agg(format('"%s" (%s) depende de "%s" (%s)', t.title, t.status, d.title, d.status), ' · '), 'nenhuma')
    FROM public.roadmap_items t
    JOIN public.roadmap_items d ON d.id = t.depends_on_task_id
   WHERE t.status IN ('in_progress', 'testing') AND d.status <> 'done'

) checks
ORDER BY ordem;
