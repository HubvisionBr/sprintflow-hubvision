import { useState } from "react";
import { Globe, Lock, SmilePlus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DAILY_LIMIT, reactionGroups, type ReactionKey } from "@/lib/reactions";
import { cn } from "@/lib/utils";

/** Botão "Reagir" ao lado de um colega na Semana do time. */
export function ReactionPicker({
  name,
  sentToday,
  onSend,
  className,
}: {
  name: string;
  sentToday: number;
  onSend: (reaction: ReactionKey) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const left = Math.max(0, DAILY_LIMIT - sentToday);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Reagir a ${name}`}
          title={`Reagir a ${name}`}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-primary/10 data-[state=open]:text-primary",
            className
          )}
        >
          <SmilePlus className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[17rem] rounded-xl p-3">
        {left === 0 ? (
          <p className="text-sm text-muted-foreground">
            Você já mandou {DAILY_LIMIT} reações para {name} hoje. Amanhã tem mais.
          </p>
        ) : (
          <div className="space-y-2.5">
            {reactionGroups.map((g) => (
              <div key={g.label}>
                <p className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium">{g.label}</span>
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    {g.isPublic ? <Globe className="h-3 w-3" aria-hidden /> : <Lock className="h-3 w-3" aria-hidden />}
                    {g.isPublic ? "todos veem" : "só a pessoa vê"}
                  </span>
                </p>
                <div className="mt-1 grid grid-cols-4 gap-1">
                  {g.items.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      aria-label={r.label}
                      title={r.label}
                      onClick={() => {
                        setOpen(false);
                        onSend(r.key);
                      }}
                      className="flex h-11 items-center justify-center rounded-lg text-2xl leading-none transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:scale-110"
                    >
                      {r.emoji}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <p className="text-[11px] text-muted-foreground">
              {left === 1 ? "Resta 1 reação" : `Restam ${left} reações`} para {name} hoje.
            </p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
