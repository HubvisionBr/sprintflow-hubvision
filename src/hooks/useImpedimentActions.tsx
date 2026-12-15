import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BlockTaskDialog,
  CreateDemandDialog,
  ResolveImpedimentDialog,
  type DemandMember,
} from "@/components/ImpedimentDialogs";
import { notifyError } from "@/lib/errors";
import { useAuth } from "@/contexts/AuthContext";
import {
  IMPEDIMENT_QUERY_PREFIXES,
  blockTask,
  createImpedimentDemand,
  resolveTaskImpediment,
  type BlockPayload,
  type DemandDraft,
  type Impediment,
} from "@/lib/impediments";

type TaskRef = { id: string; title: string; project_id?: string | null };

/**
 * Sinalizar e resolver impedimentos, e criar a demanda de um impedimento, com as janelas
 * prontas. Quem usa só chama startBlock / startResolve / startDemand e coloca `dialogs` na tela.
 */
export function useImpedimentActions(
  opts: {
    statusNames?: Record<string, string>;
    /** Membros do projeto que podem receber a demanda. Sem eles, não há opção de demanda. */
    members?: DemandMember[];
    onChanged?: () => void;
  } = {}
) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const members = opts.members ?? [];
  const [blocking, setBlocking] = useState<TaskRef | null>(null);
  const [demanding, setDemanding] = useState<TaskRef | null>(null);
  const [resolving, setResolving] = useState<{
    task: TaskRef;
    impediment: Impediment | null;
    toStatus?: string | null;
  } | null>(null);

  const refresh = () => {
    for (const key of IMPEDIMENT_QUERY_PREFIXES) queryClient.invalidateQueries({ queryKey: [...key] });
    queryClient.invalidateQueries({ queryKey: ["done-today"] });
    opts.onChanged?.();
  };

  const blockMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: BlockPayload }) => blockTask(id, data),
    onSuccess: (_d, { data }) => {
      setBlocking(null);
      refresh();
      const extras = [
        data.blockingUserId && "a pessoa foi avisada",
        data.demand && "a tarefa foi criada no backlog",
        data.linkedTaskId && "a tarefa ligada vai destravar esta",
      ].filter(Boolean);
      toast.success(`Tarefa marcada como impedida${extras.length ? `: ${extras.join(", ")}` : ""}.`);
    },
    onError: (err) => notifyError(err),
  });

  const demandMutation = useMutation({
    mutationFn: ({ id, demand }: { id: string; demand: DemandDraft }) => createImpedimentDemand(id, demand),
    onSuccess: () => {
      setDemanding(null);
      refresh();
      toast.success("Demanda criada no backlog do projeto.");
    },
    onError: (err) => notifyError(err),
  });

  const resolveMutation = useMutation({
    mutationFn: ({
      id,
      note,
      toStatus,
      actualMinutes,
    }: {
      id: string;
      note: string;
      toStatus?: string | null;
      actualMinutes?: number;
    }) => resolveTaskImpediment(id, { note, toStatus: toStatus ?? undefined, actualMinutes }),
    onSuccess: () => {
      setResolving(null);
      refresh();
      toast.success("Impedimento resolvido.");
    },
    onError: (err) => notifyError(err),
  });

  const dialogs = (
    <>
      <BlockTaskDialog
        open={!!blocking}
        taskId={blocking?.id ?? ""}
        taskTitle={blocking?.title ?? ""}
        projectId={blocking?.project_id}
        currentUserId={user?.id}
        members={members}
        loading={blockMutation.isPending}
        onOpenChange={(v) => !v && setBlocking(null)}
        onConfirm={(data) => blocking && blockMutation.mutate({ id: blocking.id, data })}
      />
      <CreateDemandDialog
        open={!!demanding}
        taskTitle={demanding?.title ?? ""}
        members={members}
        loading={demandMutation.isPending}
        onOpenChange={(v) => !v && setDemanding(null)}
        onConfirm={(demand) => demanding && demandMutation.mutate({ id: demanding.id, demand })}
      />
      <ResolveImpedimentDialog
        open={!!resolving}
        taskTitle={resolving?.task.title ?? ""}
        impediment={resolving?.impediment ?? null}
        toStatus={resolving?.toStatus}
        statusNames={opts.statusNames}
        loading={resolveMutation.isPending}
        onOpenChange={(v) => !v && setResolving(null)}
        onConfirm={({ note, actualMinutes }) =>
          resolving &&
          resolveMutation.mutate({ id: resolving.task.id, note, toStatus: resolving.toStatus, actualMinutes })
        }
      />
    </>
  );

  return {
    canCreateDemand: members.length > 0,
    startBlock: (task: TaskRef) => setBlocking(task),
    startDemand: (task: TaskRef) => setDemanding(task),
    startResolve: (task: TaskRef, impediment: Impediment | null, toStatus?: string | null) => {
      // Enviar para teste pede as respostas para o QA: primeiro resolve, depois envia.
      const direct = toStatus !== "testing";
      if (!direct) toast.info("Resolva o impedimento. A tarefa volta para Fazendo e daí você envia para teste.");
      setResolving({ task, impediment, toStatus: direct ? toStatus : "in_progress" });
    },
    dialogs,
  };
}
