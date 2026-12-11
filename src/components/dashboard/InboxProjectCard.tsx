import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Inbox, UserRound } from "lucide-react";
import { Card, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { fetchInbox } from "@/lib/inbox";
import { cn } from "@/lib/utils";

/**
 * Card fixo "Backlog sem projeto" na tela Projetos, logo depois do card Bugs. Não é um
 * projeto: abre a lista de atividades que ainda não têm projeto (/backlog-sem-projeto).
 */
export function InboxProjectCard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: items = [], isPending } = useQuery({
    queryKey: ["inbox-items"],
    queryFn: fetchInbox,
    meta: { silent: true },
    retry: false,
  });
  const mine = items.filter((i) => i.assignee_id && i.assignee_id === user?.id).length;
  const undefinedOwner = items.filter((i) => !i.assignee_id).length;
  const open = () => navigate("/backlog-sem-projeto");

  return (
    <Card
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
      className="group relative flex h-full cursor-pointer flex-col transition-colors hover:border-warning/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CardHeader className="flex-grow pb-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning">
            <Inbox className="h-5 w-5" />
          </div>
          <CardTitle className="min-w-0 flex-1 pt-1.5 font-display text-lg leading-tight">Backlog sem projeto</CardTitle>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Atividades que ainda não têm projeto. Mande para um projeto ou puxe de dentro dele.
        </p>
      </CardHeader>
      <CardFooter className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
        {isPending ? (
          <span>Carregando...</span>
        ) : items.length === 0 ? (
          <span>Nada esperando</span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Inbox className="h-3.5 w-3.5" />
              {items.length} esperando
            </span>
            {mine > 0 && (
              <span className={cn("inline-flex items-center gap-1 font-medium text-primary")}>
                <UserRound className="h-3.5 w-3.5" />
                {mine} com você
              </span>
            )}
            {undefinedOwner > 0 && <span>{undefinedOwner} a definir</span>}
          </>
        )}
      </CardFooter>
    </Card>
  );
}
