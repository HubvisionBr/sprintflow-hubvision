import { CircleHelp, Medal } from "lucide-react";
import { UserAvatar } from "@/components/UserAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Profile } from "@/hooks/useProfiles";
import { TITLES_PER_PERSON, type SeasonTitle } from "@/lib/season-titles";
import { cn } from "@/lib/utils";

type People = {
  userId: string | undefined;
  profileOf: (id: string) => Profile | undefined;
  nameOf: (id: string) => string;
};

/** Onde você está na disputa deste título, em uma frase. */
function myStatus(t: SeasonTitle, userId: string | undefined, nameOf: People["nameOf"]) {
  const mine = t.standings.find((s) => s.id === userId);
  if (t.winner && t.winner.id === userId) {
    const next = t.standings.find((s) => s.eligible && s.id !== userId);
    return next
      ? `É seu por enquanto. ${nameOf(next.id)} tem ${next.label}.`
      : "É seu por enquanto, sem ninguém na cola.";
  }
  if (!mine) return "Você ainda não entrou nesta disputa.";
  if (!mine.eligible) return `Você tem ${mine.label}, mas ainda não entra na disputa.`;
  if (t.standings[0].id === userId) return `Você lidera com ${mine.label}, mas já tem ${TITLES_PER_PERSON} títulos.`;
  return `Você tem ${mine.label}.`;
}

/** Aba Títulos: os oito do mês, sempre na mesma ordem, com como ganhar, quem está na frente e onde você está. */
export function SeasonTitles({
  titles,
  previous,
  month,
  previousMonth,
  ...people
}: { titles: SeasonTitle[]; previous: SeasonTitle[]; month: string; previousMonth: string } & People) {
  const past = previous.filter((t) => t.winner);
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        São {titles.length} títulos por mês e cada pessoa leva até {TITLES_PER_PERSON}. Quem estiver na frente quando{" "}
        {month} fechar fica com ele.
      </p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {titles.map((t) => (
          <TitleCard key={t.id} title={t} {...people} />
        ))}
      </ul>

      {past.length > 0 && (
        <section aria-label={`Títulos de ${previousMonth}`}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Medal className="h-4 w-4 text-primary" /> Quem levou em {previousMonth}
          </h3>
          <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 xl:grid-cols-4">
            {past.map((t) => (
              <li key={t.id} className="flex items-center gap-2.5 border-t border-border/70 py-2.5" title={t.how}>
                <UserAvatar profile={people.profileOf(t.winner!.id)} className="h-7 w-7 text-[10px]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{people.nameOf(t.winner!.id)}</p>
                </div>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t.winner!.label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function TitleCard({ title: t, userId, profileOf, nameOf }: { title: SeasonTitle } & People) {
  const Icon = t.icon;
  const mine = !!t.winner && t.winner.id === userId;
  return (
    <li
      className={cn(
        "flex min-w-0 flex-col rounded-xl border p-4",
        mine ? "border-primary/50 bg-primary/5" : "border-border/70",
      )}
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <h3 className="min-w-0 flex-1 font-semibold leading-tight">{t.title}</h3>
        <Popover>
          <PopoverTrigger
            className="-mr-1 rounded-md p-1 text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Regra e classificação de ${t.title}`}
            title="Regra e classificação"
          >
            <CircleHelp className="h-4 w-4" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 space-y-3 text-sm">
            <div>
              <p className="font-semibold">{t.title}</p>
              <p className="mt-1 text-muted-foreground">
                {t.how} {t.rule}
              </p>
            </div>
            {t.standings.length > 0 && (
              <ol className="divide-y divide-border/70 border-t border-border/70">
                {t.standings.map((s) => (
                  <li
                    key={s.id}
                    className={cn("flex items-center gap-2 py-1.5", !s.eligible && "text-muted-foreground")}
                  >
                    <UserAvatar profile={profileOf(s.id)} className="h-6 w-6 text-[10px]" />
                    <span className="min-w-0 flex-1 truncate">{nameOf(s.id)}</span>
                    <span className="shrink-0 text-xs tabular-nums">
                      {s.label}
                      {!s.eligible && " (fora da disputa)"}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </PopoverContent>
        </Popover>
      </div>

      <p className="mt-2.5 flex-1 text-sm leading-snug text-muted-foreground">{t.how}</p>

      <div className="mt-4 flex items-center gap-2.5">
        {t.winner ? (
          <>
            <UserAvatar profile={profileOf(t.winner.id)} className="h-9 w-9 text-xs" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{nameOf(t.winner.id)}</p>
              <p className="text-sm font-medium tabular-nums text-primary">{t.winner.label}</p>
            </div>
          </>
        ) : (
          <>
            <span className="h-9 w-9 shrink-0 rounded-full border border-dashed border-muted-foreground/40" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {t.standings.some((s) => s.eligible)
                ? `Em aberto: quem está na frente já tem ${TITLES_PER_PERSON}`
                : "Ninguém com o mínimo ainda"}
            </p>
          </>
        )}
      </div>
      <p className="mt-3 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
        {myStatus(t, userId, nameOf)}
      </p>
    </li>
  );
}
