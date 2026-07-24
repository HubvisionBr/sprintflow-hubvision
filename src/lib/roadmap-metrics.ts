// Pure helpers to derive roadmap/sprint metrics on the client.
// All functions are side-effect free and stable to call inside useMemo.

export type SprintLite = {
  id: string;
  title: string;
  start_date: string | null;
  end_date: string | null;
  finished_at: string | null;
  status: string | null;
};

export type ItemLite = {
  id: string;
  status: string;
  priority: string;
  task_type: string | null;
  estimated_hours: number | null;
  sprint_id: string | null;
  updated_at: string;
  created_at: string;
};

export type SprintMetrics = {
  sprint: SprintLite;
  total: number;
  done: number;
  completionRate: number; // 0..1
  estimatedHours: number;
  byType: Record<string, number>;
  byPriority: Record<string, number>;
  criticalDone: number;
  criticalTotal: number;
};

export function computeSprintMetrics(sprint: SprintLite, items: ItemLite[]): SprintMetrics {
  const sprintItems = items.filter((i) => i.sprint_id === sprint.id);
  const done = sprintItems.filter((i) => i.status === "done");
  const byType: Record<string, number> = {};
  const byPriority: Record<string, number> = {};
  let estimatedHours = 0;
  for (const it of done) {
    if (it.task_type) byType[it.task_type] = (byType[it.task_type] ?? 0) + 1;
    byPriority[it.priority] = (byPriority[it.priority] ?? 0) + 1;
    if (it.estimated_hours) estimatedHours += Number(it.estimated_hours);
  }
  const critical = sprintItems.filter((i) => i.priority === "critical");
  return {
    sprint,
    total: sprintItems.length,
    done: done.length,
    completionRate: sprintItems.length ? done.length / sprintItems.length : 0,
    estimatedHours,
    byType,
    byPriority,
    criticalDone: critical.filter((i) => i.status === "done").length,
    criticalTotal: critical.length,
  };
}

export function sortSprintsChrono(sprints: SprintLite[]): SprintLite[] {
  return [...sprints].sort((a, b) => {
    const da = a.start_date ? new Date(a.start_date).getTime() : 0;
    const db = b.start_date ? new Date(b.start_date).getTime() : 0;
    return da - db;
  });
}

export function movingAverage(values: number[], window = 3): (number | null)[] {
  return values.map((_, idx) => {
    const start = Math.max(0, idx - window + 1);
    const slice = values.slice(start, idx + 1);
    if (slice.length < Math.min(window, idx + 1)) return null;
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
}

export type HealthScore = { score: number; label: "Saudável" | "Atenção" | "Crítico"; tone: "success" | "warning" | "destructive" };

export function computeHealthScore(recent: SprintMetrics[]): HealthScore {
  if (!recent.length) return { score: 0, label: "Atenção", tone: "warning" };
  const last3 = recent.slice(-3);
  const avg = last3.reduce((a, m) => a + m.completionRate, 0) / last3.length;
  const score = Math.round(avg * 100);
  if (score >= 80) return { score, label: "Saudável", tone: "success" };
  if (score >= 60) return { score, label: "Atenção", tone: "warning" };
  return { score, label: "Crítico", tone: "destructive" };
}

export function generateInsight(metrics: SprintMetrics, historyAvg: number): string {
  const pct = Math.round(metrics.completionRate * 100);
  const deltaVsAvg = Math.round((metrics.completionRate - historyAvg) * 100);

  if (metrics.total === 0) {
    return "Esta sprint ainda não tem tarefas planejadas — adicione itens para acompanhar performance.";
  }
  if (metrics.completionRate >= 0.9) {
    return `Sprint sólida! A equipe entregou ${pct}% do escopo planejado${deltaVsAvg > 0 ? `, ${deltaVsAvg}pp acima da média` : ""}. Ótimo ritmo.`;
  }
  if (metrics.completionRate >= 0.7) {
    return `Boa entrega: ${pct}% concluído. Alguns itens ficaram para trás — vale um retro rápido para entender o que arrastou.`;
  }
  if (metrics.total - metrics.done >= Math.ceil(metrics.total * 0.4)) {
    return `Muitas tarefas adiadas nesta sprint (${metrics.total - metrics.done} de ${metrics.total}). Considere reduzir o volume planejado na próxima e proteger o foco.`;
  }
  return `Sprint com ${pct}% de conclusão. Revisar o escopo e priorização pode ajudar a subir a taxa nas próximas.`;
}

export function averageCompletionRate(list: SprintMetrics[]): number {
  if (!list.length) return 0;
  return list.reduce((a, m) => a + m.completionRate, 0) / list.length;
}

export function averageSprintDurationDays(sprints: SprintLite[]): number {
  const durations = sprints
    .filter((s) => s.start_date && s.end_date)
    .map((s) => {
      const start = new Date(s.start_date!).getTime();
      const end = new Date(s.end_date!).getTime();
      return Math.max(0, Math.round((end - start) / (1000 * 60 * 60 * 24)));
    });
  if (!durations.length) return 0;
  return Math.round(durations.reduce((a, b) => a + b, 0) / durations.length);
}
