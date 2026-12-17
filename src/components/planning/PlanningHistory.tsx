import { useState } from "react";
import { CalendarRange, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SprintDetailDialog } from "@/components/sprints/SprintDetailDialog";
import { PlanningPdfButton } from "@/components/planning/PlanningPdfButton";
import { ParticipantsDialog } from "@/components/planning/ParticipantsDialog";
import { EditPlanningDatesDialog } from "@/components/planning/EditPlanningDatesDialog";
import {
  PLANNING_STATUS_CLASS,
  PLANNING_STATUS_LABEL,
  fetchPlanningStats,
  planningLabel,
  supportsParticipants,
  type Planning,
} from "@/lib/planning";
import { fetchTeamSprint, type TeamSprint } from "@/lib/team-sprints";
import { cn } from "@/lib/utils";

/** Plannings finalizados: semana, situação, % concluído e tarefas não planejadas. */
export function PlanningHistory({ plannings }: { plannings: Planning[] }) {
  const done = plannings.filter((p) => p.status !== "preparing");
  const sprintIds = done.map((p) => p.sprint_id).filter(Boolean) as string[];
  const [detail, setDetail] = useState<TeamSprint | null>(null);
  const [editing, setEditing] = useState<Planning | null>(null);
  const [people, setPeople] = useState<Planning | null>(null);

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
                    <TableCell className="whitespace-nowrap font-medium tabular-nums">{planningLabel(p.week_start, p.week_end)}</TableCell>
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
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setEditing(p)}
                        title="Editar datas"
                        aria-label={`Editar datas do planning ${planningLabel(p.week_start, p.week_end)}`}
                      >
                        <CalendarRange className="mr-1 h-3.5 w-3.5" /> Datas
                      </Button>
                      {p.status === "active" && supportsParticipants(p) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => setPeople(p)}
                          aria-label={`Participantes do planning ${planningLabel(p.week_start, p.week_end)}`}
                        >
                          <Users className="mr-1 h-3.5 w-3.5" /> Participantes{p.participants?.length ? ` (${p.participants.length})` : ""}
                        </Button>
                      )}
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
      <EditPlanningDatesDialog planning={editing} plannings={plannings} open={!!editing} onOpenChange={(v) => !v && setEditing(null)} />
      <ParticipantsDialog planning={people} plannings={plannings} open={!!people} onOpenChange={(v) => !v && setPeople(null)} />
    </Card>
  );
}
