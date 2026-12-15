import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Inbox, Search, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/UserAvatar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { profileLabel, useProfiles } from "@/hooks/useProfiles";
import { notifyError } from "@/lib/errors";
import { fetchInbox, filterInbox, inboxOrigin, moveInboxItems, type InboxItem } from "@/lib/inbox";
import { priorityColors, priorityLabels } from "@/lib/task-constants";
import { formatMinutes } from "@/lib/work-time";
import { cn } from "@/lib/utils";

/** Quem participa do projeto (dono ou membro) ou é Admin pode puxar itens para ele. */
function useCanPullInto(projectId: string | null | undefined) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { data: isAdmin = false } = useIsAdmin();
  const { data: canUse = false } = useQuery({
    queryKey: ["can-pull-inbox", projectId, userId],
    enabled: !!projectId && !!userId && !isAdmin,
    queryFn: async () => {
      const [projectRes, memberRes] = await Promise.all([
        supabase.from("projects").select("user_id, project_type, status").eq("id", projectId!).maybeSingle(),
        supabase.from("project_members").select("project_id").eq("project_id", projectId!).eq("user_id", userId!).maybeSingle(),
      ]);
      if (projectRes.error) throw projectRes.error;
      return projectRes.data?.user_id === userId || !!memberRes.data;
    },
  });
  return isAdmin || canUse;
}

/**
 * Botão "Puxar do Backlog sem projeto" de cada projeto: mostra quantos itens estão esperando e
 * some quando não há nenhum (ou quando a pessoa não participa do projeto).
 */
export function PullFromInboxButton({
  projectId,
  projectName,
  shared = false,
  size = "default",
  variant = "button",
  className,
}: {
  projectId: string | null | undefined;
  projectName: string;
  /** Espaço do time: o que não tem responsável fica com quem puxa. */
  shared?: boolean;
  size?: "default" | "sm";
  /** "banner": faixa fina embaixo do título da tela, sem apertar os botões do topo. */
  variant?: "button" | "banner";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const canPull = useCanPullInto(projectId);
  const { data: items = [] } = useQuery({
    queryKey: ["inbox-items"],
    queryFn: fetchInbox,
    meta: { silent: true },
    retry: false,
    enabled: !!projectId,
  });
  if (!projectId || !canPull || items.length === 0) return null;
  const dialog = <PullFromInboxDialog open={open} onOpenChange={setOpen} projectId={projectId} projectName={projectName} shared={shared} items={items} />;
  if (variant === "banner") {
    return (
      <>
        <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-2.5", className)}>
          <Inbox className="h-4 w-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 text-sm">
            <strong className="tabular-nums">{items.length}</strong>{" "}
            {items.length === 1 ? "atividade esperando" : "atividades esperando"} no Backlog sem projeto.
          </p>
          <Button size="sm" variant="outline" className="bg-card" onClick={() => setOpen(true)}>
            {shared ? "Puxar para cá" : "Puxar para este projeto"}
          </Button>
        </div>
        {dialog}
      </>
    );
  }
  return (
    <>
      <Button
        variant="outline"
        size={size}
        className={cn(size === "default" && "h-10", className)}
        onClick={() => setOpen(true)}
        title="Trazer atividades do Backlog sem projeto para este projeto"
      >
        <Inbox className="mr-1.5 h-4 w-4" />
        Puxar do Backlog sem projeto
        <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 text-xs font-semibold tabular-nums text-primary">{items.length}</span>
      </Button>
      {dialog}
    </>
  );
}

function PullFromInboxDialog({
  open,
  onOpenChange,
  projectId,
  projectName,
  shared,
  items,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projectId: string;
  projectName: string;
  shared: boolean;
  items: InboxItem[];
}) {
  const queryClient = useQueryClient();
  const { data: profiles = [] } = useProfiles();
  const profileIndex = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setSearch("");
    setSelected(new Set());
    setExpanded(new Set());
  }, [open]);

  const nameOf = (id: string | null) => (id ? profileLabel(profileIndex.get(id), "Alguém") : null);
  const shown = filterInbox(items, { search, who: "all", userId: null, nameOf });
  const allShown = shown.length > 0 && shown.every((i) => selected.has(i.id));
  const flip = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  const pull = useMutation({
    mutationFn: () => moveInboxItems([...selected], projectId),
    onSuccess: (n) => {
      toast.success(`${n} ${n === 1 ? "atividade entrou" : "atividades entraram"} no backlog de ${projectName}.`);
      onOpenChange(false);
    },
    onError: (e) => notifyError(e),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["inbox-items"] });
      queryClient.invalidateQueries({ queryKey: ["roadmap_items", projectId] });
      queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });

  return (
    <Dialog open={open} onOpenChange={(v) => !pull.isPending && onOpenChange(v)}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[620px]">
        <DialogHeader className="border-b px-6 pb-4 pt-6">
          <DialogTitle className="flex items-center gap-2">
            <Inbox className="h-5 w-5 text-primary" /> Puxar do Backlog sem projeto
          </DialogTitle>
          <DialogDescription>
            Marque as atividades. Elas viram tarefas no backlog de <strong className="text-foreground">{projectName}</strong>, com o código do
            projeto. {shared ? "As que não têm responsável ficam com você." : "Se o responsável não for da equipe, ele entra."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3 border-b px-6 py-3">
          <Checkbox
            checked={allShown ? true : shown.some((i) => selected.has(i.id)) ? "indeterminate" : false}
            onCheckedChange={(v) =>
              setSelected((prev) => {
                const next = new Set(prev);
                for (const i of shown) {
                      if (v === true) next.add(i.id);
                      else next.delete(i.id);
                    }
                return next;
              })
            }
            aria-label="Marcar todas"
            disabled={shown.length === 0}
          />
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar atividade ou pessoa" className="h-9 pl-8 pr-8" aria-label="Buscar" />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
          {shown.length === 0 ? (
            <li className="px-6 py-10 text-center text-sm text-muted-foreground">Nenhuma atividade com essa busca.</li>
          ) : (
            shown.map((item) => {
              const isOpen = expanded.has(item.id);
              const assignee = item.assignee_id ? profileIndex.get(item.assignee_id) : null;
              const showPriority = item.priority === "high" || item.priority === "critical";
              return (
                <li key={item.id} className={cn("px-6 py-2.5", selected.has(item.id) && "bg-primary/5")}>
                  <div className="flex items-center gap-3">
                    <Checkbox checked={selected.has(item.id)} onCheckedChange={() => setSelected((s) => flip(s, item.id))} aria-label={`Marcar ${item.title}`} />
                    <button
                      type="button"
                      onClick={() => setExpanded((s) => flip(s, item.id))}
                      aria-expanded={isOpen}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left"
                    >
                      <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>
                      {showPriority && (
                        <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs", priorityColors[item.priority])}>
                          {priorityLabels[item.priority]}
                        </span>
                      )}
                      <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                        {assignee ? (
                              <UserAvatar profile={assignee} className="h-5 w-5 text-[10px]" />
                            ) : (
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/40" aria-hidden>
                                <UserRound className="h-3 w-3" />
                              </span>
                            )}
                        <span className="hidden max-w-[110px] truncate sm:inline">{assignee ? profileLabel(assignee) : "A definir"}</span>
                      </span>
                    </button>
                  </div>
                  {isOpen && (
                    <div className="ml-[3.25rem] mt-1 space-y-1 pb-1 text-sm">
                      <p className="whitespace-pre-wrap break-words text-muted-foreground">{item.description || "Sem descrição."}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.estimated_minutes != null && `${formatMinutes(item.estimated_minutes)} · `}
                        {inboxOrigin(item, nameOf)}
                      </p>
                    </div>
                  )}
                </li>
              );
            })
          )}
        </ul>

        <div className="flex flex-col-reverse gap-2 border-t bg-background px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pull.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => pull.mutate()} disabled={selected.size === 0 || pull.isPending}>
            {pull.isPending
              ? "Puxando..."
              : selected.size === 0
                ? "Marque as atividades"
                : `Puxar ${selected.size} ${shared ? "para cá" : "para este projeto"}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
