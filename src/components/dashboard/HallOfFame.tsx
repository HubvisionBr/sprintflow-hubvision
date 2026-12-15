import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronDown, CircleHelp, Crown, Medal } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Podium } from "@/components/race/Podium";
import { RaceTrack } from "@/components/race/RaceTrack";
import { RaceRules, ScoreSheet } from "@/components/race/ScoreSheet";
import { racerName } from "@/components/race/racers";
import { UserAvatar } from "@/components/UserAvatar";
import { useAuth } from "@/contexts/AuthContext";
import { useProfileIndex, type Profile } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import type { Trophy } from "@/lib/sprint-trophies";
import { isPodiumWeek } from "@/lib/season-race";
import { fetchSeasons } from "@/lib/trophy-data";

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

/**
 * Corrida da Inovação, na tela inicial. As entregas do mês, de todos os
 * projetos, viram pontos, e os pontos movem os personagens na pista. O pódio mostra a parcial e,
 * na primeira semana do mês, a festa de quem venceu o mês que fechou.
 */
export function HallOfFame() {
  const { user } = useAuth();
  const profiles = useProfileIndex();
  // Sempre começa recolhido: a tela inicial abre direto nos projetos, e a corrida abre num clique.
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const monthKey = format(new Date(), "yyyy-MM");
  const { data, isLoading } = useQuery({
    queryKey: ["hall-of-fame", monthKey],
    queryFn: () => fetchSeasons(),
    staleTime: 60_000,
    // Aberto, acompanha as entregas sozinho: ninguém precisa recarregar a página.
    refetchInterval: open ? 60_000 : false,
  });

  // Quem não é admin não enxerga todos os perfis; a corrida traz nome e foto de quem aparece nele.
  const hallPeople = useMemo(() => new Map((data?.people ?? []).map((p) => [p.id, p as Profile])), [data]);
  const profileOf = (id: string): Profile | undefined => profiles.get(id) ?? hallPeople.get(id);
  const nameOf = (id: string) => (id === user?.id ? "Você" : racerName(profileOf(id)));

  if (isLoading) return <Skeleton className="mb-6 h-[88px] rounded-xl" />;
  if (!data) return null;
  const { current, previous } = data;
  // Nada entregue nos dois meses: a faixa só ocuparia espaço.
  if (current.racers.length === 0 && previous.racers.length === 0) return null;

  const { racers } = current;
  const party = isPodiumWeek(new Date()) && previous.racers.length > 0;
  const mine = racers.find((r) => r.id === user?.id);
  const month = monthName(current.start);

  return (
    <Card className="mb-6 overflow-hidden">
      <Collapsible open={open} onOpenChange={setOpen}>
        {/* Cabeçalho da temporada: fica visível mesmo recolhido */}
        <div
          className={cn(
            "flex items-center gap-2 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-4 py-3.5 md:px-5",
            open && "border-b border-border/70"
          )}
        >
          <div
            className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-between gap-3"
            onClick={() => setOpen(!open)}
          >
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2 font-display text-lg font-bold tracking-tight">
                <Crown className="h-5 w-5 text-primary" />
                <span className={headerText}>Corrida da Inovação</span>
                <span className="rounded-full bg-background/80 px-2 py-0.5 text-xs font-semibold text-primary">
                  {month.charAt(0).toUpperCase() + month.slice(1)}
                </span>
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {current.deliveries} {current.deliveries === 1 ? "entrega" : "entregas"} na disputa · {endsIn(current.end)}
              </p>
            </div>

            {/* Recolhido: só as fotos de quem lidera, como prévia do ranking */}
            {!open && racers.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  {racers.slice(0, 5).map((r) => (
                    <UserAvatar
                      key={r.id}
                      profile={profileOf(r.id)}
                      title={`${racerName(profileOf(r.id))} · ${r.points} pontos`}
                      className="h-7 w-7 ring-2 ring-card"
                    />
                  ))}
                </div>
                <span className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{nameOf(racers[0].id)}</span> lidera com{" "}
                  {racers[0].points} pontos
                </span>
              </div>
            )}
          </div>
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-1 h-8 w-8 shrink-0 text-muted-foreground hover:bg-primary/10 hover:text-primary"
              aria-label={open ? "Recolher a Corrida da Inovação" : "Expandir a Corrida da Inovação"}
              title={open ? "Recolher" : "Expandir"}
            >
              <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
            </Button>
          </CollapsibleTrigger>
        </div>

        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none">
          <Tabs defaultValue={party ? "podio" : "pista"} className="p-4 md:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <TabsList>
                <TabsTrigger value="pista">Pista</TabsTrigger>
                <TabsTrigger value="podio">Pódio</TabsTrigger>
                <TabsTrigger value="titulos">Títulos</TabsTrigger>
              </TabsList>
              <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                {mine && (
                  <button
                    type="button"
                    onClick={() => setPicked(mine.id)}
                    title="Ver de onde vieram os seus pontos"
                    className="rounded-md px-2 py-1 hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Você está em <span className="font-semibold text-foreground">{mine.rank}º</span> com{" "}
                    <span className="font-semibold text-foreground">{mine.points} pontos</span>
                  </button>
                )}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="ghost" size="sm" className="h-8 text-xs hover:bg-primary/10 hover:text-primary">
                      <CircleHelp className="mr-1.5 h-4 w-4" /> Como pontua
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-[calc(100vw-2rem)] max-w-sm">
                    <p className="mb-1 font-semibold">Como pontua</p>
                    <RaceRules />
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <TabsContent value="pista" className="mt-0">
              {racers.length === 0 ? (
                <EmptySeason month={month} />
              ) : (
                <RaceTrack
                  racers={racers}
                  season={monthKey}
                  userId={user?.id}
                  profileOf={profileOf}
                  onPick={setPicked}
                />
              )}
            </TabsContent>

            <TabsContent value="podio" className="mt-0">
              {party ? (
                <>
                  <p className="mb-2 text-sm font-semibold">Campeões de {monthName(previous.start)}</p>
                  <Podium racers={previous.racers} closed profileOf={profileOf} />
                </>
              ) : racers.length === 0 ? (
                <EmptySeason month={month} />
              ) : (
                <>
                  <p className="mb-2 text-sm text-muted-foreground">
                    Parcial de hoje. As medalhas saem quando {month} fechar.
                  </p>
                  <Podium racers={racers} closed={false} profileOf={profileOf} />
                </>
              )}
            </TabsContent>

            <TabsContent value="titulos" className="mt-0">
              {current.trophies.length === 0 ? (
                <EmptySeason month={month} />
              ) : (
                <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                  {current.trophies.map((t, i) => (
                    <TitleCard
                      key={t.id}
                      trophy={t}
                      me={t.winnerId === user?.id}
                      profile={profileOf(t.winnerId)}
                      nameOf={nameOf}
                      order={i}
                    />
                  ))}
                </ul>
              )}

              {/* Títulos do mês anterior */}
              {previous.trophies.length > 0 && (
                <div className="mt-5 border-t border-border/70 pt-4">
                  <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold">
                    <Medal className="h-4 w-4 text-primary" />
                    <span>Títulos de {monthName(previous.start)}</span>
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
                          <UserAvatar profile={profileOf(t.winnerId)} className="h-5 w-5 text-[9px]" />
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
            </TabsContent>
          </Tabs>
        </CollapsibleContent>
      </Collapsible>
      <ScoreSheet
        racer={racers.find((r) => r.id === picked)}
        month={month}
        profileOf={profileOf}
        onClose={() => setPicked(null)}
      />
    </Card>
  );
}

function EmptySeason({ month }: { month: string }) {
  return (
    <p className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
      A corrida de {month} acabou de começar. A primeira entrega dá a largada.
    </p>
  );
}

function TitleCard({
  trophy: t,
  me,
  profile,
  nameOf,
  order,
}: {
  trophy: Trophy;
  me: boolean;
  profile: Profile | undefined;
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
        "flex min-w-0 flex-col gap-2.5 rounded-xl border p-3 transition-colors motion-safe:animate-fade-up",
        me ? "border-primary/50 bg-primary/5" : "border-border/70 hover:border-primary/30"
      )}
    >
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="truncate text-sm font-semibold">{t.title}</span>
        {hasScore && (
          <span className="ml-auto shrink-0 font-display text-sm font-semibold tabular-nums">
            {t.formatScore!(t.score!)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <UserAvatar profile={profile} className="h-6 w-6 text-[10px]" />
        <span className="min-w-0 truncate text-sm font-medium">{name}</span>
      </div>
      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{detail}</p>
    </li>
  );
}
