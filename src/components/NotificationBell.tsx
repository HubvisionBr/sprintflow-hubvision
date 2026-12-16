import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Bell, CalendarCheck, CheckCheck, CheckCircle2, ChevronsUp, ClipboardList, FileText, FlaskConical, Inbox, MessageSquareQuote, Link2, ListTodo, Unlock, XCircle, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { notifyError } from "@/lib/errors";
import {
  NOTIFICATIONS_POLL_MS,
  fetchNotificationTarget,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationAge,
  taskLink,
  type AppNotification,
} from "@/lib/notifications";

const typeIcon: Record<string, { icon: LucideIcon; className: string }> = {
  impediment_person: { icon: Ban, className: "bg-destructive/10 text-destructive" },
  demand_assigned: { icon: ClipboardList, className: "bg-primary/10 text-primary" },
  linked_task: { icon: Link2, className: "bg-warning/15 text-warning" },
  impediment_resolved: { icon: Unlock, className: "bg-success/15 text-success" },
  task_top: { icon: ChevronsUp, className: "bg-destructive text-destructive-foreground" },
  manager_request: { icon: MessageSquareQuote, className: "bg-info/10 text-info" },
  planning_week: { icon: CalendarCheck, className: "bg-info/10 text-info" },
  planning_task: { icon: ListTodo, className: "bg-info/10 text-info" },
  weekly_ready: { icon: FileText, className: "bg-primary/10 text-primary" },
  inbox_assigned: { icon: Inbox, className: "bg-warning/15 text-warning" },
  qa_testing: { icon: FlaskConical, className: "bg-primary/10 text-primary" },
  qa_approved: { icon: CheckCircle2, className: "bg-success/15 text-success" },
  qa_rejected: { icon: XCircle, className: "bg-destructive/10 text-destructive" },
};

/** Sino do topo: avisos da pessoa, com contagem dos não lidos. Clicar leva à tarefa. */
export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: items = [] } = useQuery({
    queryKey: ["notifications", user?.id],
    queryFn: () => fetchNotifications(),
    enabled: !!user,
    refetchInterval: NOTIFICATIONS_POLL_MS,
    refetchOnWindowFocus: true,
    // Banco sem a migration dos avisos: o sino fica quieto, sem mensagem de erro.
    retry: false,
    meta: { silent: true },
  });
  const unread = items.filter((n) => !n.read_at).length;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });

  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: refresh,
    onError: (e) => notifyError(e),
  });

  const openNotification = async (n: AppNotification) => {
    setOpen(false);
    try {
      if (!n.read_at) {
        await markNotificationRead(n.id);
        refresh();
      }
      // Tarefa: abre a tarefa. Item sem projeto: abre o item no Backlog sem projeto (se já
      // virou tarefa, o banco troca o aviso para a tarefa). "Sua semana": Minha semana.
      // Lê o aviso de novo: o item pode ter virado tarefa depois que a lista foi carregada.
      const target = n.inbox_item_id ? ((await fetchNotificationTarget(n.id)) ?? n) : n;
      // Em Testando: o QA pode não ser do projeto, então o aviso leva ao quadro Teste.
      const link = n.type === "qa_testing"
        ? "/teste"
        : target.roadmap_item_id
        ? await taskLink(target.roadmap_item_id)
        : target.inbox_item_id
          ? `/backlog-sem-projeto?item=${target.inbox_item_id}`
          : n.type === "inbox_assigned"
            ? "/backlog-sem-projeto"
            : n.type === "planning_week"
              ? "/minhas-tarefas?aba=semana"
              : n.type === "weekly_ready"
                ? "/configuracoes/disparos"
                : null;
      if (link) navigate(link);
      else if (target.roadmap_item_id) notifyError(new Error("Essa tarefa não existe mais."));
    } catch (e) {
      notifyError(e, "Não foi possível abrir o aviso.");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread ? `Avisos: ${unread} não lidos` : "Avisos"}
          title="Avisos"
          className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <h3 className="text-sm font-semibold">Avisos</h3>
          {unread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={markAll.isPending}
              onClick={() => markAll.mutate()}
            >
              <CheckCheck className="mr-1 h-3.5 w-3.5" /> Marcar todos como lidos
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhum aviso por aqui.</p>
        ) : (
          <ul className="max-h-[60vh] divide-y overflow-y-auto">
            {items.map((n) => {
              const t = typeIcon[n.type] ?? typeIcon.demand_assigned;
              const Icon = t.icon;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(n)}
                    className={cn(
                      "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60",
                      !n.read_at && "bg-primary/5"
                    )}
                  >
                    <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full", t.className)}>
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm leading-snug", !n.read_at && "font-semibold")}>{n.title}</span>
                      {n.body && (
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>
                      )}
                      <span className="mt-1 block text-[11px] text-muted-foreground">{notificationAge(n.created_at)}</span>
                    </span>
                    {!n.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Não lido" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
