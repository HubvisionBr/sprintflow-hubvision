import { workedMinutes } from "@/lib/work-time";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  Clock,
  User as UserIcon,
  Gauge,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  priorityColors,
  priorityLabels,
  taskTypeColors,
  BugBadge,
  difficultyLabels,
} from "@/lib/task-constants";
import { cn } from "@/lib/utils";
import { useProfileMap } from "@/hooks/useProfiles";

type Item = {
  id: string;
  title: string;
  priority: string;
  task_type: string | null;
  kind?: string | null;
  updated_at: string;
  created_at: string;
  sprint_id: string | null;
  assignee_id: string | null;
  estimated_hours: number | null;
  actual_hours: number | null;
  actual_minutes?: number | null;
  difficulty_level: string | null;
  project_id?: string | null;
};

type Props = {
  items: Item[];
  sprints: { id: string; title: string }[];
  onOpenTask?: (item: Item) => void;
  /** Quando informado, habilita a coluna e o filtro de projeto (modo portfólio). */
  projects?: { id: string; name: string }[];
  title?: string;
};

const PAGE_SIZE = 15;

export function CompletedTasksArchive({ items, sprints, onOpenTask, projects, title }: Props) {
  const profileMap = useProfileMap();
  const [q, setQ] = useState("");
  const [type, setType] = useState<string>("all");
  const [priority, setPriority] = useState<string>("all");
  const [period, setPeriod] = useState<string>("all");
  const [sprintId, setSprintId] = useState<string>("all");
  const [projectId, setProjectId] = useState<string>("all");
  const [page, setPage] = useState(1);

  const projectNameById = useMemo(
    () => new Map((projects ?? []).map((p) => [p.id, p.name])),
    [projects]
  );


  const filtered = useMemo(() => {
    const now = Date.now();
    const cutoff =
      period === "30d"
        ? now - 30 * 24 * 60 * 60 * 1000
        : period === "90d"
          ? now - 90 * 24 * 60 * 60 * 1000
          : 0;
    return items
      .filter((i) => (type === "all" ? true : (i.task_type ?? "") === type))
      .filter((i) => (priority === "all" ? true : i.priority === priority))
      .filter((i) => (sprintId === "all" ? true : i.sprint_id === sprintId))
      .filter((i) => (projectId === "all" ? true : i.project_id === projectId))
      .filter((i) => (cutoff ? new Date(i.updated_at).getTime() >= cutoff : true))
      .filter((i) => (q ? i.title.toLowerCase().includes(q.toLowerCase()) : true))
      .sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
  }, [items, q, type, priority, period, sprintId, projectId]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  // Clampa a página quando os filtros reduzem o total (evita página vazia).
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  /** Janela de páginas: 1 … n-1 [n] n+1 … total */
  const pageNumbers = useMemo<(number | "…")[]>(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const set = new Set<number>([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
    const pages = [...set].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
    const out: (number | "…")[] = [];
    pages.forEach((p, i) => {
      if (i > 0 && p - (pages[i - 1] as number) > 1) out.push("…");
      out.push(p);
    });
    return out;
  }, [totalPages, currentPage]);


  return (
    <Card className="flex flex-col overflow-hidden h-[60vh] min-h-[420px]">
      <div className="sticky top-0 z-10 bg-card border-b p-3 md:p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="font-semibold">{title ?? "Histórico de tarefas concluídas"}</h3>

            <p className="text-xs text-muted-foreground">
              {filtered.length} tarefa{filtered.length === 1 ? "" : "s"} — página {currentPage} de {totalPages}
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar tarefa..."
              className="pl-8 h-9"
            />
          </div>
        </div>
        <div className={cn("grid grid-cols-2 gap-2", projects ? "md:grid-cols-5" : "md:grid-cols-4")}>
          {projects && (
            <Select value={projectId} onValueChange={(v) => { setProjectId(v); setPage(1); }}>
              <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Projeto" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os projetos</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select value={type} onValueChange={(v) => { setType(v); setPage(1); }}>
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              <SelectItem value="FE">FE</SelectItem>
              <SelectItem value="BE">BE</SelectItem>
              <SelectItem value="DB">DB</SelectItem>
              <SelectItem value="N8N">N8N</SelectItem>
            </SelectContent>
          </Select>
          <Select value={priority} onValueChange={(v) => { setPriority(v); setPage(1); }}>
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Prioridade" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas prioridades</SelectItem>
              <SelectItem value="critical">Crítica</SelectItem>
              <SelectItem value="high">Alta</SelectItem>
              <SelectItem value="medium">Média</SelectItem>
              <SelectItem value="low">Baixa</SelectItem>
            </SelectContent>
          </Select>
          <Select value={period} onValueChange={(v) => { setPeriod(v); setPage(1); }}>
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Período" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo o período</SelectItem>
              <SelectItem value="30d">Últimos 30 dias</SelectItem>
              <SelectItem value="90d">Últimos 90 dias</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sprintId} onValueChange={(v) => { setSprintId(v); setPage(1); }}>
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Sprint" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as sprints</SelectItem>
              {sprints.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 md:p-4">
        {visible.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
            Nenhuma tarefa concluída com esses filtros.
          </div>
        ) : (
          <ul className="space-y-2">
            {visible.map((i) => {
              const sprintTitle = sprints.find((s) => s.id === i.sprint_id)?.title;
              return (
                <li key={i.id}>
                  <button
                    onClick={() => onOpenTask?.(i)}
                    className="w-full text-left rounded-lg border bg-card hover:bg-muted/40 transition-colors p-3 flex items-start gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium truncate">{i.title}</span>
                        <BugBadge kind={i.kind} />
                        {i.task_type && (
                          <span className={cn("text-xs font-bold px-1.5 py-0.5 rounded", taskTypeColors[i.task_type])}>
                            {i.task_type}
                          </span>
                        )}
                        <Badge variant="outline" className={cn("text-xs", priorityColors[i.priority])}>
                          {priorityLabels[i.priority]}
                        </Badge>
                        {projects && i.project_id && (
                          <Badge variant="secondary" className="text-xs max-w-[160px] truncate">
                            {projectNameById.get(i.project_id) ?? "Projeto"}
                          </Badge>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                        {i.assignee_id && (
                          <span className="inline-flex items-center gap-1">
                            <UserIcon className="h-3 w-3" />
                            {profileMap.get(i.assignee_id) ?? "—"}
                          </span>
                        )}
                        {workedMinutes(i) != null && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {workedMinutes(i)} min
                          </span>
                        )}

                        {i.difficulty_level && (
                          <span className="inline-flex items-center gap-1">
                            <Gauge className="h-3 w-3" />
                            {difficultyLabels[i.difficulty_level]}
                          </span>
                        )}
                        {sprintTitle && <span className="truncate">· {sprintTitle}</span>}
                        <span className="ml-auto tabular-nums">
                          {format(new Date(i.updated_at), "dd MMM yyyy", { locale: ptBR })}
                        </span>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

      </div>

      {filtered.length > PAGE_SIZE && (
        <div className="border-t bg-card px-3 py-2 md:px-4 flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground tabular-nums">
            {start + 1}–{start + visible.length} de {filtered.length}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
              aria-label="Página anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {pageNumbers.map((p, idx) =>
              p === "…" ? (
                <span key={`gap-${idx}`} className="px-1 text-xs text-muted-foreground">
                  …
                </span>
              ) : (
                <Button
                  key={p}
                  variant={p === currentPage ? "default" : "outline"}
                  size="sm"
                  className="h-8 min-w-8 px-2 tabular-nums"
                  onClick={() => setPage(p as number)}
                  aria-current={p === currentPage ? "page" : undefined}
                >
                  {p}
                </Button>
              )
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2"
              disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}
              aria-label="Próxima página"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </Card>

  );
}
