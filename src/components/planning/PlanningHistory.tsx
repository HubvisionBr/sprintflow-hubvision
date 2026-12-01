import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SprintDetailDialog } from "@/components/sprints/SprintDetailDialog";
import { PlanningPdfButton } from "@/components/planning/PlanningPdfButton";
import {
  PLANNING_STATUS_CLASS,
  PLANNING_STATUS_LABEL,
  fetchPlanningStats,
  weekLabel,
  type Planning,
} from "@/lib/planning";
import { fetchTeamSprint, type TeamSprint } from "@/lib/team-sprints";
import { cn } from "@/lib/utils";

/** Plannings finalizados: semana, situação, % concluído e tarefas não planejadas. */
export function PlanningHistory({ plannings }: { plannings: Planning[] }) {
  const done = plannings.filter((p) => p.status !== "preparing");
  const sprintIds = done.map((p) => p.sprint_id).filter(Boolean) as string[];
  const [detail, setDetail] = useState<TeamSprint | null>(null);

  const { data: stats = new Map() } = useQuery({
    queryKey: ["planning-stats", sprintIds.join(",")],
    queryFn: () => fetchPlanningStats(sprintIds),
    enabled: sprintIds.length > 0,
  });

  const openSprint = async (id: string) => {
    const s = await fetchTeamSprint(id);
    if (s) setDetail(s);
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b px-4 py-3.5 md:px-5">
        <History className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">Histórico de plannings</h2>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">{done.length}</span>
      </div>
      {done.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">Nenhum planning finalizado ainda.</p>
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Semana</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="min-w-40">Concluído</TableHead>
                <TableHead className="text-right">Não planejadas</TableHead>
                <TableHead className="text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {done.map((p) => {
                const s = (p.sprint_id && stats.get(p.sprint_id)) || { total: 0, done: 0, unplanned: 0 };
                const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
                return (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-nowrap font-medium tabular-nums">{weekLabel(p.week_start)}</TableCell>
                    <TableCell>
                      <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", PLANNING_STATUS_CLASS[p.status])}>
                        {PLANNING_STATUS_LABEL[p.status] ?? p.status}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Progress value={pct} className="h-1.5 w-20" />
                        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                          {s.done}/{s.total} · {pct}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className={cn("text-right tabular-nums", s.unplanned > 0 ? "text-warning" : "text-muted-foreground")}>
                      {s.unplanned}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <PlanningPdfButton planning={p} size="sm" variant="ghost" label="Ata" />
                      {p.sprint_id && (
                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => openSprint(p.sprint_id!)}>
                          Ver sprint
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <SprintDetailDialog sprint={detail} onOpenChange={(v) => !v && setDetail(null)} />
    </Card>
  );
}
