import { format } from "date-fns";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";
import type { Profile } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import { DAILY_CAP, LOGGED_PER_DAY, RACE_POINTS, type Racer } from "@/lib/season-race";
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
                      e.points > 0 ? "text-primary" : "text-muted-foreground",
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

const P = RACE_POINTS;
const LEVEL_RULES: [string, { easy: number; medium: number; hard: number }][] = [
  ["Entregar", P.delivery],
  ["Testar (QA)", P.tested],
  ["Registrar já pronta", P.logged],
];
const BONUS_RULES: [string, number][] = [
  ["Aprovada de primeira no teste", P.firstTry],
  ["Entregue até o prazo ou o fim da sprint", P.onTime],
  ["Testada até o dia útil seguinte", P.quickTest],
];

/** Tabela de pontos. */
export function RaceRules() {
  return (
    <div className="space-y-3 text-sm">
      <table className="w-full tabular-nums">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="pb-1 text-left font-normal">Atividade</th>
            <th className="w-14 pb-1 text-right font-normal">Fácil*</th>
            <th className="w-14 pb-1 text-right font-normal">Média</th>
            <th className="w-14 pb-1 text-right font-normal">Difícil</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70 border-y border-border/70">
          {LEVEL_RULES.map(([what, v]) => (
            <tr key={what}>
              <td className="py-2 text-muted-foreground">{what}</td>
              <td className="py-2 text-right font-semibold">{v.easy}</td>
              <td className="py-2 text-right font-semibold">{v.medium}</td>
              <td className="py-2 text-right font-semibold">{v.hard}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div>
        <p className="mb-1 text-xs text-muted-foreground">Pontos a mais</p>
        <dl className="space-y-1.5">
          {BONUS_RULES.map(([what, worth]) => (
            <div key={what} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{what}</dt>
              <dd className="shrink-0 font-semibold tabular-nums">+{worth}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="border-t border-border/70 pt-2 text-xs leading-relaxed text-muted-foreground">
        Cada pessoa soma até {DAILY_CAP} pontos por dia. Das registradas já prontas, só as {LOGGED_PER_DAY} primeiras do
        dia contam. Aprovar e reprovar no teste valem o mesmo.
        <br />* Sem dificuldade informada vale como fácil.
      </p>
    </div>
  );
}
