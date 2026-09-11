-- Recreate portfolio RPCs when the existing database schema predates migration tracking.
CREATE OR REPLACE FUNCTION public.portfolio_projects(_from timestamptz DEFAULT NULL, _to timestamptz DEFAULT NULL)
RETURNS TABLE (
  project_id uuid,
  name text,
  status text,
  created_at timestamptz,
  completed_at timestamptz,
  duration_days integer,
  sprints_total integer,
  sprints_completed integer,
  tasks_total integer,
  tasks_done integer,
  health_score integer,
  health_sprints integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
WITH sprint_rates AS (
  SELECT
    s.project_id,
    s.id,
    COUNT(i.id) AS total,
    COUNT(i.id) FILTER (WHERE i.status = 'done') AS done,
    ROW_NUMBER() OVER (
      PARTITION BY s.project_id
      ORDER BY COALESCE(s.finished_at, s.end_date::timestamptz) DESC NULLS LAST
    ) AS rn
  FROM public.sprints s
  LEFT JOIN public.roadmap_items i ON i.sprint_id = s.id
  WHERE s.status = 'completed' OR s.finished_at IS NOT NULL
  GROUP BY s.project_id, s.id, s.finished_at, s.end_date
),
health AS (
  SELECT
    sr.project_id,
    COUNT(*)::int AS health_sprints,
    ROUND(AVG(CASE WHEN sr.total > 0 THEN sr.done::numeric / sr.total ELSE 0 END) * 100)::int AS health_score
  FROM sprint_rates sr
  WHERE sr.rn <= 3
  GROUP BY sr.project_id
),
sprint_counts AS (
  SELECT
    s.project_id,
    COUNT(*)::int AS sprints_total,
    COUNT(*) FILTER (WHERE s.status = 'completed' OR s.finished_at IS NOT NULL)::int AS sprints_completed
  FROM public.sprints s
  GROUP BY s.project_id
),
task_counts AS (
  SELECT
    i.project_id,
    COUNT(*)::int AS tasks_total,
    COUNT(*) FILTER (
      WHERE i.status = 'done'
        AND (_from IS NULL OR i.updated_at >= _from)
        AND (_to IS NULL OR i.updated_at <= _to)
    )::int AS tasks_done
  FROM public.roadmap_items i
  WHERE i.project_id IS NOT NULL
  GROUP BY i.project_id
)
SELECT
  p.id,
  p.name,
  p.status,
  p.created_at,
  CASE WHEN p.status = 'completed' THEN p.updated_at END AS completed_at,
  GREATEST(
    0,
    (EXTRACT(EPOCH FROM (
      COALESCE(CASE WHEN p.status = 'completed' THEN p.updated_at END, now()) - p.created_at
    )) / 86400)
  )::int AS duration_days,
  COALESCE(sc.sprints_total, 0),
  COALESCE(sc.sprints_completed, 0),
  COALESCE(tc.tasks_total, 0),
  COALESCE(tc.tasks_done, 0),
  h.health_score,
  COALESCE(h.health_sprints, 0)
FROM public.projects p
LEFT JOIN sprint_counts sc ON sc.project_id = p.id
LEFT JOIN task_counts tc ON tc.project_id = p.id
LEFT JOIN health h ON h.project_id = p.id;
$$;

CREATE OR REPLACE FUNCTION public.portfolio_kpis(
  _from timestamptz DEFAULT NULL,
  _to timestamptz DEFAULT NULL,
  _statuses text[] DEFAULT NULL,
  _project_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  projects_completed integer,
  tasks_done integer,
  avg_delivery_days numeric,
  avg_health numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
SELECT
  COUNT(*) FILTER (
    WHERE pp.status = 'completed'
      AND (_from IS NULL OR pp.completed_at >= _from)
      AND (_to IS NULL OR pp.completed_at <= _to)
  )::int AS projects_completed,
  COALESCE(SUM(pp.tasks_done), 0)::int AS tasks_done,
  ROUND(AVG(pp.duration_days) FILTER (WHERE pp.status = 'completed'), 1) AS avg_delivery_days,
  ROUND(AVG(pp.health_score) FILTER (WHERE pp.health_score IS NOT NULL), 0) AS avg_health
FROM public.portfolio_projects(_from, _to) pp
WHERE (_project_ids IS NULL OR pp.project_id = ANY(_project_ids))
  AND (_statuses IS NULL OR pp.status = ANY(_statuses));
$$;

REVOKE ALL ON FUNCTION public.portfolio_projects(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portfolio_projects(timestamptz, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.portfolio_kpis(timestamptz, timestamptz, text[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.portfolio_kpis(timestamptz, timestamptz, text[], uuid[]) TO authenticated;
