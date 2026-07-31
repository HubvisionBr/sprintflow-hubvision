import { useState } from "react";
import { Card } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Circle, PlayCircle, ExternalLink } from "lucide-react";
import { cn, parseLocalDate } from "@/lib/utils";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useNavigate } from "react-router-dom";
import type { SprintMetrics } from "@/lib/roadmap-metrics";

type Props = {
  metrics: SprintMetrics[]; // chronological order
  projectId: string;
};

function statusMeta(m: SprintMetrics) {
  const isDone = m.sprint.status === "completed" || !!m.sprint.finished_at;
  if (isDone) {
    return {
      icon: CheckCircle2,
      dotClass: "bg-success text-success-foreground border-success",
      lineClass: "bg-success/40",
      label: "Concluída",
    };
  }
  if (m.sprint.status === "active") {
    return {
      icon: PlayCircle,
      dotClass: "bg-primary text-primary-foreground border-primary",
      lineClass: "bg-primary/40",
      label: "Em andamento",
    };
  }
  return {
    icon: Circle,
    dotClass: "bg-muted text-muted-foreground border-border",
    lineClass: "bg-border",
    label: "Planejada",
  };
}

function formatRange(m: SprintMetrics) {
  const s = m.sprint.start_date ? format(parseLocalDate(m.sprint.start_date)!, "dd/MM", { locale: ptBR }) : "—";
  const e = m.sprint.end_date ? format(parseLocalDate(m.sprint.end_date)!, "dd/MM/yy", { locale: ptBR }) : "—";
  return `${s} → ${e}`;
}

export function SprintTimeline({ metrics, projectId }: Props) {
  const [selected, setSelected] = useState<SprintMetrics | null>(null);
  const navigate = useNavigate();

  if (!metrics.length) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">
        Nenhuma sprint registrada ainda. Ao criar sprints no projeto, a linha do tempo aparece aqui.
      </Card>
    );
  }

  return (
    <>
      <Card className="p-4 md:p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-semibold">Linha do tempo</h3>
            <p className="text-xs text-muted-foreground">
              Marcos do projeto — clique em uma sprint para ver detalhes
            </p>
          </div>
        </div>

        {/* Horizontal scroll container */}
        <div className="overflow-x-auto pb-2 -mx-2 px-2">
          <div className="relative flex items-start gap-6 min-w-max py-4">
            {/* Connecting line */}
            <div className="absolute left-0 right-0 top-[34px] h-0.5 bg-border" aria-hidden />

            {metrics.map((m) => {
              const meta = statusMeta(m);
              const Icon = meta.icon;
              return (
                <button
                  key={m.sprint.id}
                  onClick={() => setSelected(m)}
                  className="relative flex flex-col items-center gap-2 w-40 shrink-0 group text-center focus:outline-none"
                >
                  <div
                    className={cn(
                      "h-[26px] w-[26px] rounded-full border-2 flex items-center justify-center z-10 transition-transform group-hover:scale-110",
                      meta.dotClass
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="text-xs font-medium line-clamp-2 group-hover:text-primary transition-colors">
                    {m.sprint.title}
                  </div>
                  <div className="text-[10px] text-muted-foreground tabular-nums">
                    {formatRange(m)}
                  </div>
                  <Badge variant="outline" className="text-[10px] font-normal">
                    {m.done}/{m.total}
                  </Badge>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      <Sheet open={!!selected} onOpenChange={(v) => !v && setSelected(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
          {selected && (
            <>
              <SheetHeader className="text-left">
                <SheetTitle className="pr-6">{selected.sprint.title}</SheetTitle>
                <SheetDescription>{formatRange(selected)}</SheetDescription>
              </SheetHeader>
              <div className="mt-6 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <Card className="p-3">
                    <div className="text-[10px] text-muted-foreground uppercase">Total</div>
                    <div className="text-lg font-semibold">{selected.total}</div>
                  </Card>
                  <Card className="p-3">
                    <div className="text-[10px] text-muted-foreground uppercase">Concluídas</div>
                    <div className="text-lg font-semibold">{selected.done}</div>
                  </Card>
                  <Card className="p-3">
                    <div className="text-[10px] text-muted-foreground uppercase">Taxa</div>
                    <div className="text-lg font-semibold">
                      {Math.round(selected.completionRate * 100)}%
                    </div>
                  </Card>
                </div>

                {selected.criticalTotal > 0 && (
                  <Card className="p-3">
                    <div className="text-xs text-muted-foreground">Tarefas críticas</div>
                    <div className="text-sm font-medium">
                      {selected.criticalDone} de {selected.criticalTotal} resolvidas
                    </div>
                  </Card>
                )}

                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() =>
                    navigate(`/sprint-board?project=${projectId}&sprint=${selected.sprint.id}`)
                  }
                >
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Abrir quadro da sprint
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
