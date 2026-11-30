import { useMemo, useState } from "react";
import { formatWorkTime, type WorkTimeUnit } from "@/lib/work-time";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Download,
  FileSpreadsheet,
  Info,
  Printer,
} from "lucide-react";
import { healthFromScore } from "@/lib/roadmap-metrics";


export type PortfolioProjectRow = {
  project_id: string;
  name: string;
  status: string;
  project_type: string;
  created_at: string;
  completed_at: string | null;
  duration_days: number;
  sprints_total: number;
  sprints_completed: number;
  tasks_total: number;
  tasks_done: number;
  health_score: number | null;
  health_sprints: number;
};

type SortKey =
  | "name"
  | "status"
  | "sprints_completed"
  | "tasks_done"
  | "duration_days"
  | "health_score"
  | "minutes";

const statusLabels: Record<string, string> = {
  active: "Ativo",
  completed: "Concluído",
  suspended: "Suspenso",
};

const statusStyles: Record<string, string> = {
  active: "bg-primary/10 text-primary border-primary/20",
  completed: "bg-success/10 text-success border-success/20",
  suspended: "bg-warning/10 text-warning border-warning/20",
};

const healthDot: Record<string, string> = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  muted: "bg-muted-foreground/40",
};

export const HEALTH_EXPLANATION =
  "O Health Score de cada projeto é a média de conclusão das suas 3 últimas sprints finalizadas. Projetos com 1 ou 2 sprints finalizadas usam as sprints disponíveis e recebem o selo \"Dados parciais\" — em vez de uma nota baixa artificial. Projetos sem nenhuma sprint finalizada aparecem como \"—\" (sem dados). A variação nos KPIs compara com o período imediatamente anterior de mesmo tamanho.";

export function ProjectsComparisonTable({
  rows,
  onSelect,
  filterSummary,
  minutesByProject,
  unit = "h",
}: {
  rows: PortfolioProjectRow[];
  onSelect?: (projectId: string) => void;
  /** Descrição dos filtros ativos, usada no nome do CSV e no cabeçalho de impressão. */
  filterSummary?: string;
  /** Minutos apontados por projeto, no mesmo período/filtro das linhas. */
  minutesByProject?: { project_id: string; minutes: number }[];
  /** Unidade escolhida para mostrar o tempo apontado. */
  unit?: WorkTimeUnit;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("health_score");
  const [asc, setAsc] = useState(false);

  const minutesMap = useMemo(
    () => new Map((minutesByProject ?? []).map((h) => [h.project_id, h.minutes])),
    [minutesByProject]
  );

  const rowsWithHours = useMemo(
    () => rows.map((r) => ({ ...r, minutes: minutesMap.get(r.project_id) ?? 0 })),
    [rows, minutesMap]
  );

  const sorted = useMemo(() => {
    const dir = asc ? 1 : -1;
    return [...rowsWithHours].sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      if (typeof va === "string" || typeof vb === "string") {
        return String(va ?? "").localeCompare(String(vb ?? ""), "pt-BR") * dir;
      }
      return (((va as number) ?? -1) - ((vb as number) ?? -1)) * dir;
    });
  }, [rowsWithHours, sortKey, asc]);

  const toggle = (key: SortKey) => {
    if (key === sortKey) setAsc((v) => !v);
    else {
      setSortKey(key);
      setAsc(key === "name");
    }
  };

  /** CSV das linhas já filtradas + ordenadas, com as mesmas colunas da tabela. */
  const exportCsv = () => {
    const headers = [
      "Projeto",
      "Status",
      "Sprints finalizadas",
      "Sprints totais",
      "Tarefas concluídas",
      "Tarefas totais",
      "Duração (dias)",
      "Health Score",
      "Sprints no cálculo do Health",
      "Minutos gastos",
      "Horas gastas",
    ];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      headers.map(esc).join(";"),
      ...sorted.map((r) =>
        [
          r.name,
          statusLabels[r.status] ?? r.status,
          r.sprints_completed,
          r.sprints_total,
          r.tasks_done,
          r.tasks_total,
          r.duration_days,
          r.health_sprints === 0 ? "sem dados" : r.health_score,
          r.health_sprints,
          r.minutes,
          (Math.round((r.minutes / 60) * 10) / 10).toLocaleString("pt-BR"),
        ]
          .map(esc)
          .join(";")
      ),
    ];
    // BOM garante acentuação correta ao abrir no Excel.
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };


  const Th = ({
    k,
    label,
    align = "left",
    hint,
  }: {
    k: SortKey;
    label: string;
    align?: "left" | "right";
    hint?: string;
  }) => {
    const arrow = (
      <button
        type="button"
        onClick={() => toggle(k)}
        className="inline-flex text-muted-foreground hover:text-foreground transition-colors"
        aria-label={`Ordenar por ${label}`}
      >
      {sortKey !== k ? (
        <ArrowUpDown className="h-3 w-3 opacity-50" />
      ) : asc ? (
        <ArrowUp className="h-3 w-3" />
      ) : (
        <ArrowDown className="h-3 w-3" />
      )}
      </button>
    );
    const info = hint ? (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={hint}
            onClick={(e) => e.stopPropagation()}
            className="text-muted-foreground hover:text-foreground transition-colors no-print"
          >
            <Info className="h-3 w-3" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-[260px] text-xs">{hint}</TooltipContent>
      </Tooltip>
    ) : null;

    return (
      <th
        className={cn(
          "px-3 py-2 font-medium whitespace-nowrap align-middle",
          align === "right" ? "text-right" : "text-left"
        )}
      >
        <span
          className={cn(
            "inline-flex items-center gap-1",
            align === "right" ? "justify-end" : "justify-start"
          )}
        >
          {align === "right" && info}
          {align === "right" && arrow}
          <button
            onClick={() => toggle(k)}
            className={cn(
              "hover:text-foreground transition-colors",
              sortKey === k ? "text-foreground" : "text-muted-foreground"
            )}
          >
            {label}
          </button>
          {align === "left" && arrow}
          {align === "left" && info}
        </span>
      </th>
    );
  };


  return (
    <Card className="overflow-hidden">
      <div className="border-b p-3 md:p-4 flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-semibold flex items-center gap-1.5">
            Comparativo de projetos
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Como o Health Score é calculado"
                  className="text-muted-foreground hover:text-foreground transition-colors no-print"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-[320px] text-xs leading-relaxed">
                {HEALTH_EXPLANATION}
              </TooltipContent>
            </Tooltip>
          </h3>
          <p className="text-xs text-muted-foreground">
            Clique em uma linha para abrir o Roadmap do projeto.
            {filterSummary ? ` · ${filterSummary}` : ""}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 text-xs no-print">
              <Download className="mr-2 h-3.5 w-3.5" /> Exportar
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => exportCsv()}>
              <FileSpreadsheet className="mr-2 h-4 w-4" /> Exportar CSV
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setTimeout(() => window.print(), 50)}>
              <Printer className="mr-2 h-4 w-4" /> Exportar PDF / Imprimir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {sorted.length === 0 ? (
        <div className="py-14 text-center text-sm text-muted-foreground">
          Nenhum projeto para os filtros selecionados.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs">
              <tr>
                <Th k="name" label="Projeto" />
                <Th k="status" label="Status" />
                <Th
                  k="sprints_completed"
                  label="Sprints (fin./total)"
                  align="right"
                  hint="Formato X/Y: X sprints finalizadas de Y sprints criadas no projeto."
                />
                <Th
                  k="tasks_done"
                  label="Tarefas"
                  align="right"
                  hint="Formato X/Y: X tarefas concluídas no período filtrado, de Y tarefas do projeto."
                />
                <Th k="duration_days" label="Duração" align="right" />
                <Th
                  k="minutes"
                  label={unit === "min" ? "Minutos" : "Horas"}
                  align="right"
                  hint="Soma do tempo apontado (em minutos) ao concluir tarefas do projeto, no período filtrado."
                />
                <Th k="health_score" label="Health" align="right" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const health = healthFromScore(r.health_score, r.health_sprints);
                const suspended = r.status === "suspended";
                return (
                  <tr
                    key={r.project_id}
                    onClick={() => onSelect?.(r.project_id)}
                    className={cn(
                      "border-t hover:bg-muted/40 cursor-pointer transition-colors",
                      suspended && "opacity-60 hover:opacity-100"
                    )}
                  >
                    <td className="px-3 py-2.5 max-w-[240px]">
                      <span className="block truncate font-medium">{r.name}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline" className={cn("text-xs", statusStyles[r.status] ?? "")}>
                        {statusLabels[r.status] ?? r.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {r.sprints_completed}
                      <span className="text-muted-foreground">/{r.sprints_total}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {r.tasks_done}
                      <span className="text-muted-foreground">/{r.tasks_total}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {r.duration_days}d
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {r.minutes > 0 ? (
                        formatWorkTime(r.minutes, unit)
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1.5 justify-end">
                        {health.partial && (
                          <span className="text-xs text-muted-foreground">
                            parcial
                          </span>
                        )}
                        <span className={cn("h-2 w-2 rounded-full", healthDot[health.tone])} />
                        <span className="tabular-nums">
                          {health.sampleSize === 0 ? "—" : health.score}
                        </span>
                        {health.sampleSize === 0 && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                aria-label="Por que não há Health Score?"
                                onClick={(e) => e.stopPropagation()}
                                className="text-muted-foreground hover:text-foreground transition-colors no-print"
                              >
                                <Info className="h-3 w-3" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-[260px] text-xs leading-relaxed">
                              Nenhuma sprint finalizada ainda. O Health Score é calculado apenas com
                              base em sprints marcadas como concluídas.
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

    </Card>
  );
}
