import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronDown, Crown, Medal } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";
import { useAuth } from "@/contexts/AuthContext";
import { profileLabel, useProfileIndex, type Profile } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import type { Trophy } from "@/lib/sprint-trophies";
import { fetchSeasons, shortName } from "@/lib/trophy-data";

/** Quantos títulos aparecem em cartões. O ranking ao lado mostra todo mundo. */
const MAX_CARDS = 6;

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

type Standing = { id: string; titles: Trophy[]; rank: number };

/** Ranking da temporada: quem segura mais títulos; empate divide a posição. */
function rankStandings(trophies: Trophy[], nameOf: (id: string) => string): Standing[] {
  const byPerson = new Map<string, Trophy[]>();
  for (const t of trophies) byPerson.set(t.winnerId, [...(byPerson.get(t.winnerId) ?? []), t]);
  const sorted = [...byPerson]
    .map(([id, titles]) => ({ id, titles }))
    .sort((a, b) => b.titles.length - a.titles.length || nameOf(a.id).localeCompare(nameOf(b.id)));
  let rank = 0;
  return sorted.map((s, i) => {
    if (i === 0 || s.titles.length !== sorted[i - 1].titles.length) rank = i + 1;
    return { ...s, rank };
  });
}

/**
 * Hall da Fama da tela inicial, em temporadas mensais: todas as entregas do mês disputam
 * os títulos no mesmo pote. À direita, o ranking de quem segura mais títulos; embaixo, os
 * campeões do mês anterior.
 */
export function HallOfFame() {
  const { user } = useAuth();
  const profiles = useProfileIndex();
  // Sempre começa recolhido: a tela inicial abre direto nos projetos, e o Hall abre num clique.
  const [open, setOpen] = useState(false);

  const monthKey = format(new Date(), "yyyy-MM");
  const { data, isLoading } = useQuery({
    queryKey: ["hall-of-fame", monthKey],
    queryFn: () => fetchSeasons(),
    staleTime: 5 * 60_000,
  });

  // Quem não é admin não enxerga todos os perfis; o Hall traz nome e foto de quem aparece nele.
  const hallPeople = useMemo(() => new Map((data?.people ?? []).map((p) => [p.id, p as Profile])), [data]);
  const profileOf = (id: string): Profile | undefined => profiles.get(id) ?? hallPeople.get(id);
  const fullName = (id: string) => shortName(profileLabel(profileOf(id), ""));
  const nameOf = (id: string) => (id === user?.id ? "Você" : fullName(id));

  const standings = useMemo(
    () => rankStandings(data?.current.trophies ?? [], fullName),
    // fullName depende só dos perfis
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, profiles, hallPeople]
  );

  if (isLoading) return <Skeleton className="mb-6 h-[88px] rounded-xl" />;
  if (!data) return null;
  const { current, previous } = data;
  // Nada entregue nos dois meses: a faixa só ocuparia espaço.
  if (current.trophies.length === 0 && previous.trophies.length === 0) return null;

  const mine = current.trophies.filter((t) => t.winnerId === user?.id).length;
  // Só 6 cartões. Com mais títulos em disputa, ficam os de quem está mais alto no ranking;
  // conforme alguém passa à frente, os cartões dele entram no lugar. A ordem de exibição
  // continua a dos títulos, para os cartões não ficarem trocando de posição à toa.
  const rankOf = new Map(standings.map((st) => [st.id, st.rank]));
  const chosen = new Set(
    [...current.trophies]
      .map((t, i) => ({ t, i }))
      .sort((a, b) => (rankOf.get(a.t.winnerId) ?? 99) - (rankOf.get(b.t.winnerId) ?? 99) || a.i - b.i)
      .slice(0, MAX_CARDS)
      .map(({ t }) => t.id)
  );
  const visible = current.trophies.filter((t) => chosen.has(t.id));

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
                <span className={headerText}>Hall da Fama</span>
                <span className="rounded-full bg-background/80 px-2 py-0.5 text-xs font-semibold text-primary">
                  Temporada de {monthName(current.start)}
                </span>
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {current.deliveries} {current.deliveries === 1 ? "entrega" : "entregas"} na disputa · {endsIn(current.end)}
              </p>
            </div>

            {/* Recolhido: só as fotos de quem lidera, como prévia do ranking */}
            {!open && standings.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  {standings.slice(0, 5).map((s) => (
                    <UserAvatar
                      key={s.id}
                      profile={profileOf(s.id)}
                      title={`${fullName(s.id)} · ${s.titles.length} ${s.titles.length === 1 ? "título" : "títulos"}`}
                      className="h-7 w-7 ring-2 ring-card"
                    />
                  ))}
                </div>
                <span className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{nameOf(standings[0].id)}</span> lidera
                </span>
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
          <p className="px-4 pt-4 text-xs text-muted-foreground md:px-5">
            {mine > 0 ? (
              <>
                <span className="font-semibold text-primary">
                  Você segura {mine} {mine === 1 ? "título" : "títulos"}.
                </span>{" "}
              </>
            ) : null}
            Os títulos são de quem estiver na frente quando o mês virar.
          </p>
          <div className="grid gap-5 p-4 pt-3 md:p-5 md:pt-3 lg:grid-cols-[minmax(0,1fr)_17rem]">
            {/* Títulos em disputa no mês */}
            <div className="min-w-0">

              {current.trophies.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                  A temporada de {monthName(current.start)} acabou de começar. A primeira entrega abre a disputa.
                </p>
              ) : (
                <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                  {visible.map((t, i) => (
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
            </div>

            {/* Ranking da temporada */}
            {standings.length > 0 && (
              <aside className="order-first min-w-0 lg:relative lg:order-none">
                <div className="flex flex-col rounded-xl border border-border/70 bg-muted/30 p-3 lg:absolute lg:inset-0">
                <h3 className="mb-2 shrink-0 px-1 text-[11px] font-semibold uppercase tracking-wide text-primary">
                  Ranking da temporada · {standings.length} {standings.length === 1 ? "pessoa" : "pessoas"}
                </h3>
                <ol className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
                  {standings.map((s, i) => (
                    <RankRow
                      key={s.id}
                      standing={s}
                      name={fullName(s.id)}
                      me={s.id === user?.id}
                      profile={profileOf(s.id)}
                      order={i}
                      previousCount={previous.trophies.filter((t) => t.winnerId === s.id).length}
                      monthLabel={monthName(current.start)}
                      previousLabel={monthName(previous.start)}
                    />
                  ))}
                </ol>
                </div>
              </aside>
            )}
          </div>

          {/* Campeões do mês anterior */}
          {previous.trophies.length > 0 && (
            <div className="border-t border-border/70 bg-muted/30 px-4 py-3.5 md:px-5">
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
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

/** Linha do ranking: posição, foto, nome, títulos e os ícones de cada título.
 * Foto e nome abrem o mini perfil da pessoa. */
function RankRow({
  standing: s,
  name,
  me,
  profile,
  order,
  previousCount,
  monthLabel,
  previousLabel,
}: {
  standing: Standing;
  name: string;
  me: boolean;
  profile: Profile | undefined;
  order: number;
  previousCount: number;
  monthLabel: string;
  previousLabel: string;
}) {
  const count = s.titles.length;
  return (
    <li
      style={{ animationDelay: `${order * 40}ms` }}
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 motion-safe:animate-fade-up",
        me && "bg-primary/10"
      )}
    >
      <span
        className={cn(
          "w-4 shrink-0 text-center font-display text-sm font-bold tabular-nums",
          s.rank === 1 ? "text-primary" : "text-muted-foreground"
        )}
      >
        {s.rank}
      </span>
      <Dialog>
        <DialogTrigger asChild>
          <button
            type="button"
            className="group/who flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Ver perfil de ${name}`}
          >
            <UserAvatar
              profile={profile}
              className={cn(
                "h-8 w-8 transition-transform group-hover/who:scale-105",
                s.rank === 1 && "ring-2 ring-primary ring-offset-1 ring-offset-card"
              )}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-medium underline-offset-2 group-hover/who:underline">{name}</span>
                {me && <span className="shrink-0 text-[10px] font-semibold uppercase text-primary">você</span>}
              </div>
              <div className="flex items-center gap-1 text-muted-foreground">
                {s.titles.slice(0, 6).map((t) => {
                  const Icon = t.icon;
                  return <Icon key={t.id} className="h-3 w-3" aria-label={t.title} />;
                })}
              </div>
            </div>
          </button>
        </DialogTrigger>
        <DialogContent className="max-w-sm gap-0 p-0 sm:rounded-xl">
          <MiniProfile
            standing={s}
            name={name}
            me={me}
            profile={profile}
            previousCount={previousCount}
            monthLabel={monthLabel}
            previousLabel={previousLabel}
          />
        </DialogContent>
      </Dialog>
      <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
        <span className={cn("font-display text-base font-semibold", s.rank === 1 ? "text-primary" : "text-foreground")}>
          {count}
        </span>{" "}
        {count === 1 ? "título" : "títulos"}
      </span>
    </li>
  );
}

/** Mini perfil do ranking (pop-up): quem é, em que posição está e o que está segurando no mês. */
function MiniProfile({
  standing: s,
  name,
  me,
  profile,
  previousCount,
  monthLabel,
  previousLabel,
}: {
  standing: Standing;
  name: string;
  me: boolean;
  profile: Profile | undefined;
  previousCount: number;
  monthLabel: string;
  previousLabel: string;
}) {
  const count = s.titles.length;
  return (
    <div>
      <div className="flex items-center gap-4 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-5 pr-10">
        <UserAvatar profile={profile} className="h-20 w-20 text-2xl ring-2 ring-card" />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <DialogTitle className="truncate font-display text-lg font-semibold">{name}</DialogTitle>
            {me && <span className="shrink-0 text-[10px] font-semibold uppercase text-primary">você</span>}
          </div>
          {profile?.email && profile.display_name && (
            <div className="truncate text-xs text-muted-foreground">{profile.email}</div>
          )}
          <DialogDescription className="mt-1 text-xs">
            <span className="font-semibold text-primary">{s.rank}º lugar</span>
            <span className="text-muted-foreground">
              {" "}
              · {count} {count === 1 ? "título" : "títulos"} em {monthLabel}
            </span>
          </DialogDescription>
        </div>
      </div>

      <ul className="space-y-2.5 p-4">
        {s.titles.map((t) => {
          const Icon = t.icon;
          return (
            <li key={t.id} className="flex items-start gap-2.5" title={t.reason}>
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">{t.title}</span>
                  {t.formatScore && t.score != null && (
                    <span className="shrink-0 text-xs font-semibold tabular-nums">{t.formatScore(t.score)}</span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{t.reason}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="border-t border-border/70 bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
        {previousCount > 0 ? (
          <>
            Em {previousLabel}:{" "}
            <span className="font-semibold text-foreground">
              {previousCount} {previousCount === 1 ? "título" : "títulos"}
            </span>
          </>
        ) : (
          <>Sem títulos em {previousLabel}.</>
        )}
      </div>
    </div>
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
