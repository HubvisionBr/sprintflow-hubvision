import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { FlaskConical } from "lucide-react";
import { Card, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchQaTasks, summarizeQa } from "@/lib/qa";
import { cn } from "@/lib/utils";

/** Card fixo "Teste" na tela Projetos: abre o quadro do QA (/teste) com tudo que está em Testando. */
export function QaProjectCard() {
  const navigate = useNavigate();
  const { data: tasks = [], isPending } = useQuery({
    queryKey: ["qa-tasks"],
    queryFn: fetchQaTasks,
    meta: { silent: true },
    retry: false,
  });
  const s = summarizeQa(tasks);

  return (
    <Card
      role="link"
      tabIndex={0}
      onClick={() => navigate("/teste")}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate("/teste");
        }
      }}
      className="group relative flex h-full cursor-pointer flex-col transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CardHeader className="flex-grow pb-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FlaskConical className="h-5 w-5" />
          </div>
          <CardTitle className="min-w-0 flex-1 pt-1.5 font-display text-lg leading-tight">Teste</CardTitle>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Atividades de todos os projetos esperando o QA
        </p>
      </CardHeader>
      <CardFooter className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-4 text-xs text-muted-foreground">
        {isPending ? (
          <span>Carregando...</span>
        ) : (
          <>
            <span>{s.waiting} para testar</span>
            <span aria-hidden>·</span>
            <span>{s.testing} em teste</span>
            <span aria-hidden>·</span>
            <span className={cn(s.rejected > 0 && "font-medium text-destructive")}>
              {s.rejected} {s.rejected === 1 ? "reprovada" : "reprovadas"}
            </span>
          </>
        )}
      </CardFooter>
    </Card>
  );
}
