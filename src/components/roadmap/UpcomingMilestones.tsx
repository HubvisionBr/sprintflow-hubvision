import { parseLocalDate } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Flag, CalendarDays } from "lucide-react";
import { format, differenceInCalendarDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { SprintLite } from "@/lib/roadmap-metrics";
import { useNavigate } from "react-router-dom";

type Props = {
  sprints: SprintLite[];
  projectId: string;
};

export function UpcomingMilestones({ sprints, projectId }: Props) {
  const navigate = useNavigate();
  const now = Date.now();
  const upcoming = sprints
    .filter((s) => {
      if (s.status === "completed" || s.finished_at) return false;
      if (!s.start_date) return false;
      return parseLocalDate(s.start_date)!.getTime() >= now;
    })
    .sort((a, b) => parseLocalDate(a.start_date)!.getTime() - parseLocalDate(b.start_date)!.getTime())
    .slice(0, 5);

  return (
    <Card className="p-4 md:p-6 flex flex-col h-full">
      <div className="mb-4">
        <h3 className="font-semibold">Próximos marcos</h3>
        <p className="text-xs text-muted-foreground">
          Sprints planejadas com data de início futura
        </p>
      </div>

      {upcoming.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-10 border-2 border-dashed rounded-lg">
          <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-3">
            <Flag className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">Nenhum marco planejado</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-xs">
            Crie sprints com data de início no futuro para vê-las aqui.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {upcoming.map((s) => {
            const daysUntil = differenceInCalendarDays(parseLocalDate(s.start_date)!, new Date());
            return (
              <li key={s.id}>
                <button
                  onClick={() => navigate(`/sprint-board?project=${projectId}&sprint=${s.id}`)}
                  className="w-full text-left rounded-lg border bg-card hover:bg-muted/40 transition-colors p-3 flex items-center gap-3"
                >
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <Flag className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{s.title}</div>
                    <div className="text-[11px] text-muted-foreground inline-flex items-center gap-1 mt-0.5">
                      <CalendarDays className="h-3 w-3" />
                      {format(parseLocalDate(s.start_date)!, "dd MMM", { locale: ptBR })}
                      {s.end_date && ` → ${format(parseLocalDate(s.end_date)!, "dd MMM yy", { locale: ptBR })}`}
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0">
                    {daysUntil === 0 ? "Hoje" : `Em ${daysUntil}d`}
                  </Badge>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
