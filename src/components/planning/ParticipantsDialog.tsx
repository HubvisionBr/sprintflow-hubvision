import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ParticipantsPicker } from "@/components/planning/ParticipantsPicker";
import { UserAvatar } from "@/components/UserAvatar";
import { profileLabel, useProfiles } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import {
  PLANNING_QUERY_KEYS,
  fetchCapacityAdjustments,
  fetchOpenWork,
  planningLabel,
  setPlanningParticipants,
  suggestedParticipants,
  type Planning,
} from "@/lib/planning";
import { SPRINT_QUERY_KEYS } from "@/lib/team-sprints";

const UNDEFINED = "none";

/**
 * Escolher ou editar os participantes de um planning, em preparação ou em andamento. Quem sai
 * com atividade em aberto precisa dizer para quem ela vai; o que já foi concluído fica com quem fez.
 */
export function ParticipantsDialog({
  planning,
  plannings,
  open,
  onOpenChange,
}: {
  planning: Planning | null;
  plannings: Planning[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { data: profiles = [] } = useProfiles();
  const id = planning?.id ?? "";
  const work = useQuery({
    queryKey: ["planning-open-work", id],
    queryFn: () => fetchOpenWork(id),
    enabled: open && !!id,
    staleTime: 0,
    gcTime: 0,
  });
  const { data: adjustments = [] } = useQuery({
    queryKey: ["planning-capacity", id],
    queryFn: () => fetchCapacityAdjustments(id),
    enabled: open && !!id,
  });

  /** null = ainda não mexeu: mostra os gravados ou a sugestão. */
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [target, setTarget] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    setChosen(null);
    setTarget({});
  }, [open, id]);

  const initial = useMemo(() => {
    if (!planning) return [];
    if (planning.participants?.length) return planning.participants;
    return suggestedParticipants(plannings, profiles, planning.week_start);
  }, [planning, plannings, profiles]);
  const value = chosen ?? initial;

  const byId = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const leaving = [...(work.data ?? new Map<string, number>())].filter(([userId]) => !value.includes(userId));
  // Quem foi escolhido para receber e depois também saiu deixa de valer.
  const targetOf = (userId: string) => {
    const t = target[userId];
    return t && (t === UNDEFINED || value.includes(t)) ? t : "";
  };
  const missing = leaving.some(([userId]) => !targetOf(userId));

  const save = useMutation({
    mutationFn: () =>
      setPlanningParticipants(
        id,
        value,
        Object.fromEntries(leaving.map(([userId]) => [userId, targetOf(userId) === UNDEFINED ? null : targetOf(userId)]))
      ),
    onSuccess: () => {
      for (const key of [...PLANNING_QUERY_KEYS, ...SPRINT_QUERY_KEYS]) queryClient.invalidateQueries({ queryKey: key });
      toast.success("Participantes salvos.");
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
  });

  if (!planning) return null;
  const receivers = value.map((v) => byId.get(v)).filter((p) => !!p);

  return (
    <Dialog open={open} onOpenChange={(v) => !save.isPending && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" /> Participantes do planning
          </DialogTitle>
          <DialogDescription>
            Semana {planningLabel(planning.week_start, planning.week_end)}. As atividades vão só para quem participa, e as horas do planning são a soma
            das horas dessas pessoas.
          </DialogDescription>
        </DialogHeader>

        <ParticipantsPicker
          profiles={profiles}
          period={planning}
          adjustments={new Map(adjustments.map((a) => [a.user_id, a.available_minutes]))}
          value={value}
          onChange={setChosen}
          disabled={save.isPending}
        />

        {leaving.length > 0 && value.length > 0 && (
          <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3">
            <p className="text-sm font-medium">Estas pessoas não participam e têm atividades em aberto. Para quem passar?</p>
            {leaving.map(([userId, items]) => (
              <div key={userId} className="flex flex-wrap items-center gap-2 text-sm">
                <UserAvatar profile={byId.get(userId)} className="h-6 w-6 text-[10px]" />
                <span className="min-w-0 flex-1 truncate">
                  {profileLabel(byId.get(userId))}{" "}
                  <span className="text-muted-foreground">
                    · {items} {items === 1 ? "atividade" : "atividades"}
                  </span>
                </span>
                <Select value={targetOf(userId)} onValueChange={(v) => setTarget((t) => ({ ...t, [userId]: v }))}>
                  <SelectTrigger className="w-full sm:w-56" aria-label={`Passar as atividades de ${profileLabel(byId.get(userId))} para`}>
                    <SelectValue placeholder="Escolher pessoa" />
                  </SelectTrigger>
                  <SelectContent>
                    {receivers.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {profileLabel(p)}
                      </SelectItem>
                    ))}
                    <SelectItem value={UNDEFINED}>Deixar a definir</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">O que já foi concluído continua com quem fez.</p>
          </div>
        )}
        {work.isError && <p className="text-sm text-destructive">Não foi possível conferir as atividades em aberto. Feche e tente de novo.</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => save.mutate()} disabled={!value.length || !work.isSuccess || missing || save.isPending}>
            {save.isPending ? "Salvando..." : "Salvar participantes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
