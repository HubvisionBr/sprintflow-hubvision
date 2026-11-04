import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronDown, Crown, Medal } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAuth } from "@/contexts/AuthContext";
import { useProfileMap } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import type { Trophy } from "@/lib/sprint-trophies";
import { fetchSeasons, shortName } from "@/lib/trophy-data";

const COLLAPSED = 8;

const OPEN_KEY = "sprintflow:hall-of-fame-open";

// Lembra se a pessoa deixou o Hall aberto ou recolhido (só neste navegador).
function readOpen() {
  try {
    return localStorage.getItem(OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

function saveOpen(open: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, open ? "1" : "0");
  } catch {
    /* navegação privada ou armazenamento bloqueado: só não lembra */
  }
}

// Texto do cabeçalho no gradiente inverso ao do fundo: neutro onde o fundo é tingido
// (esquerda) e na cor primária onde o fundo some (direita).
const headerText = "bg-gradient-to-r from-foreground to-primary bg-clip-text text-transparent";

const monthName = (d: Date) => format(d, "MMMM", { locale: ptBR });

function endsIn(end: Date) {
  const days = differenceInCalendarDays(end, new Date()) - 1;
  if (days <= 0) return "último dia";
  if (days === 1) return "termina amanhã";
  return `termina em ${days} dias`;
}

function Avatar({ name, me, className }: { name: string; me: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold uppercase",
        me ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground",
        className
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}

/**
 * Hall da Fama da tela inicial, em temporadas mensais: todas as entregas do mês disputam
 * os títulos no mesmo pote. Embaixo, os campeões do mês anterior.
 */
export function HallOfFame() {
  const { user } = useAuth();
  const profileMap = useProfileMap();
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(readOpen);
  const toggle = (next: boolean) => {
    setOpen(next);
    saveOpen(next);
  };

  const monthKey = format(new Date(), "yyyy-MM");
  const { data, isLoading } = useQuery({
    queryKey: ["hall-of-fame", monthKey],
    queryFn: () => fetchSeasons(),
    staleTime: 5 * 60_000,
  });

  const nameOf = (id: string) => (id === user?.id ? "Você" : shortName(profileMap.get(id)));

  // Placar da temporada: quem segura mais títulos.
  const standings = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of data?.current.trophies ?? []) counts.set(t.winnerId, (counts.get(t.winnerId) ?? 0) + 1);
    return Array.from(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [data]);

  if (isLoading) return <Skeleton className="mb-6 h-72 rounded-xl" />;
  if (!data) return null;
  const { current, previous } = data;
  // Nada entregue nos dois meses: a faixa só ocuparia espaço.
  if (current.trophies.length === 0 && previous.trophies.length === 0) return null;

  const mine = current.trophies.filter((t) => t.winnerId === user?.id).length;
  const visible = showAll ? current.trophies : current.trophies.slice(0, COLLAPSED);

  return (
    <Card className="mb-6 overflow-hidden">
      <Collapsible open={open} onOpenChange={toggle}>
        {/* Cabeçalho da temporada: fica visível mesmo recolhido */}
        <div
          className={cn(
            "flex items-start gap-2 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-4 py-4 md:px-5",
            open && "border-b border-border/70"
          )}
        >
          <div
            className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-start justify-between gap-3"
            onClick={() => toggle(!open)}
          >
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold tracking-tight">
                <Crown className="h-5 w-5 text-primary" />
                <span className={headerText}>Hall da Fama</span>
                <span className="rounded-full bg-background/80 px-2 py-0.5 text-xs font-semibold text-primary">
                  Temporada de {monthName(current.start)}
                </span>
              </h2>
              <p className={cn("mt-1 text-xs", headerText)}>
                {current.deliveries} {current.deliveries === 1 ? "entrega" : "entregas"} na disputa · {endsIn(current.end)}.
                Os títulos são de quem estiver na frente quando o mês virar.
              </p>
            </div>
            {standings.length > 0 && (
              <div className="flex min-w-0 flex-col items-start gap-1.5 sm:items-end">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                  Mais títulos
                </span>
                <ol className="flex flex-wrap gap-1.5">
                  {standings.map(([id, count], i) => (
                    <li
                      key={id}
                      className={cn(
                        "flex items-center gap-1.5 rounded-full border bg-background/80 py-0.5 pl-0.5 pr-2.5 text-xs",
                        id === user?.id ? "border-primary/40" : "border-border/70"
                      )}
                    >
                      <Avatar name={nameOf(id)} me={id === user?.id} className="h-5 w-5 text-[10px]" />
                      <span className="font-medium">{nameOf(id)}</span>
                      <span className={cn("font-semibold tabular-nums", i === 0 ? "text-primary" : "text-muted-foreground")}>
                        ×{count}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-1 h-8 w-8 shrink-0 text-muted-foreground hover:bg-primary/10 hover:text-primary"
              aria-label={open ? "Recolher Hall da Fama" : "Expandir Hall da Fama"}
              title={open ? "Recolher" : "Expandir"}
            >
              <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
            </Button>
          </CollapsibleTrigger>
        </div>

        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none">
          {/* Títulos em disputa no mês */}
          <div className="p-4 md:p-5">
            {mine > 0 && (
              <p className="mb-3 text-sm">
                <span className="font-semibold text-primary">Você está segurando {mine} {mine === 1 ? "título" : "títulos"}.</span>{" "}
                <span className="text-muted-foreground">Segure até o fim do mês.</span>
              </p>
            )}

            {current.trophies.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                A temporada de {monthName(current.start)} acabou de começar. A primeira entrega abre a disputa.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {visible.map((t, i) => (
                  <TitleCard key={t.id} trophy={t} me={t.winnerId === user?.id} nameOf={nameOf} order={i} />
                ))}
              </ul>
            )}

            {current.trophies.length > COLLAPSED && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                onClick={() => setShowAll((v) => !v)}
              >
                {showAll ? "Mostrar menos" : `Ver todos os ${current.trophies.length} títulos`}
              </Button>
            )}
          </div>

          {/* Campeões do mês anterior */}
          {previous.trophies.length > 0 && (
            <div className="border-t border-border/70 bg-muted/30 px-4 py-4 md:px-5">
              <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold">
                <Medal className="h-4 w-4 text-primary" />
                <span>Campeões de {monthName(previous.start)}</span>
                <span className="font-normal text-muted-foreground">· {previous.deliveries} entregas</span>
              </h3>
              <ul className="flex flex-wrap gap-2">
                {previous.trophies.map((t, i) => {
                  const Icon = t.icon;
                  const me = t.winnerId === user?.id;
                  return (
                    <li
                      key={t.id}
                      title={t.reason}
                      style={{ animationDelay: `${150 + i * 35}ms` }}
                      className={cn(
                        "flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-3 text-xs motion-safe:animate-fade-up",
                        me ? "border-primary/40" : "border-border/70"
                      )}
                    >
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-semibold">{t.title}</span>
                      <span className="text-muted-foreground">{nameOf(t.winnerId)}</span>
                      {t.formatScore && t.score != null && (
                        <span className="tabular-nums text-muted-foreground">· {t.formatScore(t.score)}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function TitleCard({
  trophy: t,
  me,
  nameOf,
  order,
}: {
  trophy: Trophy;
  me: boolean;
  nameOf: (id: string) => string;
  /** Posição na grade: os cartões surgem um depois do outro. */
  order: number;
}) {
  const Icon = t.icon;
  const name = nameOf(t.winnerId);
  const hasScore = !!t.formatScore && t.score != null;

  let detail = t.reason;
  if (hasScore) {
    detail = !t.runnerUp
      ? "Sem ninguém na cola ainda."
      : t.runnerUp.score === t.score
        ? `Empatado com ${nameOf(t.runnerUp.id)}.`
        : `${nameOf(t.runnerUp.id)} vem atrás com ${t.formatScore!(t.runnerUp.score)}.`;
  }

  return (
    <li
      title={t.reason}
      style={{ animationDelay: `${order * 50}ms` }}
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-xl border p-3.5 transition-colors motion-safe:animate-fade-up",
        me ? "border-primary/50 bg-primary/5" : "border-border/70 hover:border-primary/30"
      )}
    >
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <span className="truncate text-sm font-semibold">{t.title}</span>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <Avatar name={name} me={me} className="h-8 w-8 text-xs" />
        <span className="min-w-0 truncate text-sm font-medium">{name}</span>
        {hasScore && (
          <span className="ml-auto shrink-0 font-display text-sm font-semibold tabular-nums">
            {t.formatScore!(t.score!)}
          </span>
        )}
      </div>
      <p className="line-clamp-2 text-xs text-muted-foreground">{detail}</p>
    </li>
  );
}
