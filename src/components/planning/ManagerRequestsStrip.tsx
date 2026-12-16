import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageSquareQuote } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/errors";
import { pullInboxToPlanning } from "@/lib/inbox";
import { addBacklogTasks, fetchWaitingRequests } from "@/lib/planning";
import type { PlanningData } from "@/components/planning/planning-context";

/** O que o gestor pediu "para o próximo planning" e ainda não está neste. */
export function ManagerRequestsStrip({ data }: { data: PlanningData }) {
  const queryClient = useQueryClient();
  const preparing = data.planning.status === "preparing";
  const { data: waiting } = useQuery({
    queryKey: ["manager-requests-waiting"],
    queryFn: fetchWaitingRequests,
    enabled: preparing,
    // Banco sem a migration: a faixa não aparece.
    retry: false,
    meta: { silent: true },
  });
  const here = new Set(data.drafts.map((d) => d.task_id));
  const tasks = (waiting?.tasks ?? []).filter((t) => !here.has(t.id));
  const inbox = waiting?.inbox ?? [];
  const n = tasks.length + inbox.length;

  const bring = useMutation({
    mutationFn: async () => {
      await addBacklogTasks(data.planning.id, tasks);
      if (inbox.length) await pullInboxToPlanning(inbox.map((i) => i.id));
    },
    onSuccess: () => toast.success(n === 1 ? "O pedido entrou no planning." : `${n} pedidos entraram no planning.`, { position: "top-center" }),
    onError: (e) => notifyError(e),
    onSettled: () => {
      for (const key of ["manager-requests-waiting", "planning-drafts", "inbox-items"]) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  if (!preparing || !n) return null;
  const titles = [...tasks, ...inbox].map((t) => t.title);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-info/30 bg-info/5 px-4 py-2.5 text-sm">
      <MessageSquareQuote className="h-4 w-4 shrink-0 text-info" aria-hidden />
      <p className="min-w-[14rem] flex-1">
        <strong>{n}</strong> {n === 1 ? "pedido do gestor espera" : "pedidos do gestor esperam"} este planning:{" "}
        <span className="text-muted-foreground">
          {titles.slice(0, 3).join("; ")}
          {n > 3 && ` e mais ${n - 3}`}.
        </span>
      </p>
      <Button size="sm" variant="outline" className="bg-card" onClick={() => bring.mutate()} disabled={bring.isPending}>
        {bring.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
        Trazer para o planning
      </Button>
    </div>
  );
}
