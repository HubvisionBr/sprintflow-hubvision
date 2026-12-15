import { format } from "date-fns";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";
import type { Profile } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import { DAILY_LIMIT, RACE_POINTS, type Racer } from "@/lib/season-race";
import { racerName } from "./racers";

/** Extrato: de onde veio cada ponto da pessoa no mês. Aberto a todos. */
export function ScoreSheet({
  racer,
  month,
  profileOf,
  onClose,
}: {
  racer: Racer | undefined;
  month: string;
  profileOf: (id: string) => Profile | undefined;
  onClose: () => void;
}) {
  const profile = racer && profileOf(racer.id);
  return (
    <Dialog open={!!racer} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-md grid-rows-[auto_minmax(0,1fr)] gap-0 p-0 sm:rounded-xl">
        {racer && (
          <>
            <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b border-border/70 p-5 pr-12 text-left">
              <UserAvatar profile={profile} className="h-12 w-12 text-base" />
              <div className="min-w-0">
                <DialogTitle className="truncate">{racerName(profile)}</DialogTitle>
                <DialogDescription>
                  {racer.rank}º lugar · {racer.points} pontos em {month}
                </DialogDescription>
              </div>
            </DialogHeader>
            <ul className="divide-y divide-border/70 overflow-y-auto px-5 py-2">
              {racer.entries.map((e) => (
                <li key={e.key} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">{e.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {format(e.at, "dd/MM")} · {e.parts.join(" · ")}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-sm font-semibold tabular-nums",
                      e.points > 0 ? "text-primary" : "text-muted-foreground"
                    )}
                  >
                    {e.points > 0 ? `+${e.points}` : "0"}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const RULES: [string, string][] = [
  ["Entrega fácil ou sem dificuldade", `${RACE_POINTS.easy} (até ${DAILY_LIMIT.easy} por dia)`],
  ["Entrega média", `${RACE_POINTS.medium}`],
  ["Entrega difícil", `${RACE_POINTS.hard}`],
  ["Aprovada de primeira no teste", `+${RACE_POINTS.firstTry}`],
  ["Entregue até o prazo ou o fim da sprint", `+${RACE_POINTS.onTime}`],
  ["Registrada já pronta", `${RACE_POINTS.logged} (até ${DAILY_LIMIT.logged} por dia)`],
  ["QA testou uma atividade", `${RACE_POINTS.tested}`],
];

/** Tabela de pontos. */
export function RaceRules() {
  return (
    <dl className="divide-y divide-border/70 text-sm">
      {RULES.map(([what, worth]) => (
        <div key={what} className="flex justify-between gap-4 py-2">
          <dt className="text-muted-foreground">{what}</dt>
          <dd className="shrink-0 font-semibold tabular-nums">{worth}</dd>
        </div>
      ))}
    </dl>
  );
}
