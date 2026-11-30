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
import {
  IMPEDIMENT_QUERY_PREFIXES,
  blockTask,
  createImpedimentDemand,
  resolveTaskImpediment,
  type DemandDraft,
  type Impediment,
  type ImpedimentCategory,
} from "@/lib/impediments";

type TaskRef = { id: string; title: string };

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
    mutationFn: ({
      id,
      category,
      justification,
      demand,
    }: {
      id: string;
      category: ImpedimentCategory;
      justification: string;
      demand: DemandDraft | null;
    }) => blockTask(id, category, justification, demand),
    onSuccess: (_d, vars) => {
      setBlocking(null);
      refresh();
      toast.success(
        vars.demand ? "Tarefa impedida e demanda criada no backlog." : "Tarefa marcada como impedida."
      );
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
        taskTitle={blocking?.title ?? ""}
        members={members}
        loading={blockMutation.isPending}
        onOpenChange={(v) => !v && setBlocking(null)}
        onConfirm={(category, justification, demand) =>
          blocking && blockMutation.mutate({ id: blocking.id, category, justification, demand })
        }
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
    startResolve: (task: TaskRef, impediment: Impediment | null, toStatus?: string | null) =>
      setResolving({ task, impediment, toStatus }),
    dialogs,
  };
}
