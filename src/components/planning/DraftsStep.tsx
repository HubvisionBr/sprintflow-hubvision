import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Inbox, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DraftRow } from "@/components/planning/DraftRow";
import { BacklogPickerDialog } from "@/components/planning/BacklogPickerDialog";
import { notifyError } from "@/lib/errors";
import { deleteDraft, draftIssues, type PlanningDraft } from "@/lib/planning";
import type { PlanningData } from "@/components/planning/planning-context";

/** Etapa "Atividades": tarefas novas e as puxadas do backlog. */
export function DraftsStep({ data, onEdit, onNew }: { data: PlanningData; onEdit: (d: PlanningDraft) => void; onNew: () => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [backlogOpen, setBacklogOpen] = useState(false);

  const list = useMemo(() => {
    const own = data.drafts.filter((d) => d.kind !== "carryover");
    const q = search.trim().toLowerCase();
    return own
      .map((d) => ({ d, pending: draftIssues(d, data.membersByProject).length > 0 }))
      .filter(({ d, pending }) => (!q || d.title.toLowerCase().includes(q)) && (!onlyPending || pending))
      .sort((a, b) => Number(b.pending) - Number(a.pending));
  }, [data.drafts, data.membersByProject, search, onlyPending]);

  const total = data.drafts.filter((d) => d.kind !== "carryover").length;
  const pendingCount = data.drafts.filter((d) => d.kind !== "carryover" && draftIssues(d, data.membersByProject).length > 0).length;

  const remove = useMutation({
    mutationFn: (d: PlanningDraft) => deleteDraft(d.id),
    onSuccess: (_r, d) => {
      queryClient.invalidateQueries({ queryKey: ["planning-drafts"] });
      toast.success(d.kind === "new" ? "Atividade excluída." : "Tarefa tirada do planning. Ela continua no backlog.");
    },
    onError: (e) => notifyError(e),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onNew}>
          <Plus className="mr-1.5 h-4 w-4" /> Nova atividade
        </Button>
        <Button variant="outline" onClick={() => setBacklogOpen(true)}>
          <Inbox className="mr-1.5 h-4 w-4" /> Puxar do backlog
        </Button>
        <div className="ml-auto flex w-full flex-wrap items-center gap-3 sm:w-auto">
          {pendingCount > 0 && (
            <Label className="flex cursor-pointer items-center gap-2 text-xs font-normal text-muted-foreground">
              <Switch checked={onlyPending} onCheckedChange={setOnlyPending} />
              Só a definir ({pendingCount})
            </Label>
          )}
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Buscar atividade" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      {total === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <ClipboardList className="h-8 w-8 text-muted-foreground" />
          <div>
            <p className="font-medium">Nenhuma atividade ainda</p>
            <p className="mt-1 text-sm text-muted-foreground">Crie as atividades combinadas na reunião ou puxe tarefas do backlog.</p>
          </div>
        </Card>
      ) : list.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">Nenhuma atividade com esse filtro.</Card>
      ) : (
        <Card className="divide-y overflow-hidden">
          {list.map(({ d }) => (
            <DraftRow key={d.id} draft={d} data={data} onEdit={onEdit} onDelete={(x) => remove.mutate(x)} />
          ))}
        </Card>
      )}

      <BacklogPickerDialog data={data} open={backlogOpen} onOpenChange={setBacklogOpen} />
    </div>
  );
}
