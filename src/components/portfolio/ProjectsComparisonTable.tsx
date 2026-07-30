import { useMemo, useState } from "react";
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
  | "health_score";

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
}: {
  rows: PortfolioProjectRow[];
  onSelect?: (projectId: string) => void;
  /** Descrição dos filtros ativos, usada no nome do CSV e no cabeçalho de impressão. */
  filterSummary?: string;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("health_score");
  const [asc, setAsc] = useState(false);

  const sorted = useMemo(() => {
    const dir = asc ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      if (typeof va === "string" || typeof vb === "string") {
        return String(va ?? "").localeCompare(String(vb ?? ""), "pt-BR") * dir;
      }
      return (((va as number) ?? -1) - ((vb as number) ?? -1)) * dir;
    });
  }, [rows, sortKey, asc]);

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


  const Th = ({ k, label, align = "left" }: { k: SortKey; label: string; align?: "left" | "right" }) => (
    <th className={cn("px-3 py-2 font-medium", align === "right" && "text-right")}>
      <button
        onClick={() => toggle(k)}
        className={cn(
          "inline-flex items-center gap-1 hover:text-foreground transition-colors",
          sortKey === k ? "text-foreground" : "text-muted-foreground"
        )}
      >
        {label}
        {sortKey !== k ? (
          <ArrowUpDown className="h-3 w-3 opacity-50" />
        ) : asc ? (
          <ArrowUp className="h-3 w-3" />
        ) : (
          <ArrowDown className="h-3 w-3" />
        )}
      </button>
    </th>
  );

  return (
    <Card className="overflow-hidden">
      <div className="border-b p-3 md:p-4">
        <h3 className="font-semibold">Comparativo de projetos</h3>
        <p className="text-xs text-muted-foreground">
          Clique em uma linha para abrir o Roadmap do projeto.
        </p>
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
                <Th k="sprints_completed" label="Sprints" align="right" />
                <Th k="tasks_done" label="Tarefas" align="right" />
                <Th k="duration_days" label="Duração" align="right" />
                <Th k="health_score" label="Health" align="right" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const health = healthFromScore(r.health_score, r.health_sprints);
                return (
                  <tr
                    key={r.project_id}
                    onClick={() => onSelect?.(r.project_id)}
                    className="border-t hover:bg-muted/40 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2.5 max-w-[240px]">
                      <span className="block truncate font-medium">{r.name}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline" className={cn("text-[10px]", statusStyles[r.status] ?? "")}>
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
                    <td className="px-3 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1.5 justify-end">
                        <span className={cn("h-2 w-2 rounded-full", healthDot[health.tone])} />
                        <span className="tabular-nums">
                          {health.sampleSize === 0 ? "—" : health.score}
                        </span>
                        {health.partial && (
                          <span className="text-[9px] uppercase tracking-wide text-muted-foreground">
                            parcial
                          </span>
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
