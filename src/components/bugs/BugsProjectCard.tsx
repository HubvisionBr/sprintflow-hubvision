import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Ban, Bug, CheckCircle2, CircleDot } from "lucide-react";
import { Card, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchBugs, summarizeBugs } from "@/lib/bugs";
import { cn } from "@/lib/utils";

/**
 * Card fixo "Bugs" na tela Projetos, sempre o primeiro dos ativos e para todos. Não é um
 * projeto de verdade: abre o quadro com os bugs de todos os projetos (/bugs).
 */
export function BugsProjectCard() {
  const navigate = useNavigate();
  const { data: bugs = [], isPending } = useQuery({
    queryKey: ["bugs"],
    queryFn: fetchBugs,
    meta: { silent: true },
    retry: false,
  });
  const s = summarizeBugs(bugs);

  return (
    <Card
      role="link"
      tabIndex={0}
      onClick={() => navigate("/bugs")}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate("/bugs");
        }
      }}
      className="group relative flex h-full cursor-pointer flex-col transition-colors hover:border-destructive/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CardHeader className="flex-grow pb-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
            <Bug className="h-5 w-5" />
          </div>
          <CardTitle className="min-w-0 flex-1 pt-1.5 font-display text-lg leading-tight">Bugs</CardTitle>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
            <Bug className="h-3 w-3" /> Todos os projetos
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Erros encontrados e corrigidos em todos os projetos, num quadro só.
        </p>
      </CardHeader>
      <CardFooter className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
        {isPending ? (
          <span>Carregando...</span>
        ) : (
          <>
            <span className={cn("inline-flex items-center gap-1", s.open > 0 && "font-medium text-destructive")}>
              <CircleDot className="h-3.5 w-3.5" />
              {s.open} {s.open === 1 ? "aberto" : "abertos"}
            </span>
            {s.blocked > 0 && (
              <span className="inline-flex items-center gap-1 text-destructive">
                <Ban className="h-3.5 w-3.5" />
                {s.blocked} {s.blocked === 1 ? "impedido" : "impedidos"}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              {s.fixed30} {s.fixed30 === 1 ? "concluído" : "concluídos"} em 30 dias
            </span>
          </>
        )}
      </CardFooter>
    </Card>
  );
}
