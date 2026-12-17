import { ChevronDown, TimerOff } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PlanBadge } from "@/components/PlanBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { useLiveClocks } from "@/hooks/useLiveClocks";
import { liveByPerson, type LiveClock, type LivePerson } from "@/lib/live-clock";
import { formatMinutes } from "@/lib/work-time";

const time = (minutes: number) => (minutes ? formatMinutes(minutes) : "0 min");

/** "desde 15:13", no horário de Brasília. */
const since = (iso: string) =>
  `desde ${new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}`;

function TaskRow({ task, onOpen }: { task: LiveClock; onOpen?: (id: string) => void }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        {onOpen ? (
          <button
            type="button"
            onClick={() => onOpen(task.id)}
            className="line-clamp-2 rounded text-left text-sm font-medium hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {task.title}
          </button>
        ) : (
          <p className="line-clamp-2 text-sm font-medium">{task.title}</p>
        )}
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>{task.project_name}</span>
          <PlanBadge task={task} />
        </p>
      </div>
      <p className="shrink-0 text-right tabular-nums">
        <span className={task.running_since ? "font-bold" : "font-medium text-muted-foreground"}>{time(task.minutes)}</span>
        {task.running_since && <span className="block text-xs text-muted-foreground">{since(task.running_since)}</span>}
      </p>
    </li>
  );
}

function PersonBlock({ person, canOpen, onOpen }: { person: LivePerson; canOpen: (id: string) => boolean; onOpen: (id: string) => void }) {
  const row = (t: LiveClock) => <TaskRow key={t.id} task={t} onOpen={canOpen(t.id) ? onOpen : undefined} />;
  return (
    <div className="min-w-0 rounded-lg border p-4">
      <div className="flex items-center gap-2.5">
        <UserAvatar profile={{ email: null, display_name: person.name, avatar_url: person.avatar_url }} className="h-8 w-8" />
        <div className="min-w-0">
          <p className="truncate font-semibold">{person.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {person.running.length ? (
              <>
                <span className="h-2 w-2 rounded-full bg-success motion-safe:animate-pulse" aria-hidden />
                Fazendo {person.running.length === 1 ? "1 atividade" : `${person.running.length} atividades`}
              </>
            ) : (
              "Nenhum relógio contando"
            )}
          </p>
        </div>
      </div>
      {person.running.length > 0 && <ul className="mt-2 divide-y">{person.running.map(row)}</ul>}
      {person.stopped.length > 0 && (
        <Collapsible className="mt-2 border-t pt-2">
          <CollapsibleTrigger className="group flex w-full items-center gap-1.5 rounded py-1 text-left text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <TimerOff className="h-3.5 w-3.5" aria-hidden />
            <span className="flex-1">{person.stopped.length} em Fazendo com o relógio parado</span>
            <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="divide-y">{person.stopped.map(row)}</ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

/** Quem está fazendo o quê agora, em qualquer projeto, e o tempo de cada atividade pelo relógio. */
export function LiveCard({ canOpen, onOpen }: { canOpen: (id: string) => boolean; onOpen: (id: string) => void }) {
  const { data, isError } = useLiveClocks(true);
  // Banco ainda sem a migration: não mostra nada.
  if (data === null || (!data && !isError)) return null;
  const people = liveByPerson(data ?? []);
  const active = people.filter((p) => p.running.length).length;
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold">Fazendo agora</h2>
        {people.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {active === 1 ? "1 pessoa" : `${active} pessoas`} com o relógio contando
          </p>
        )}
      </div>
      {isError && !data ? (
        <p className="mt-3 text-sm text-muted-foreground">Não foi possível carregar os relógios. A tela tenta de novo sozinha.</p>
      ) : !people.length ? (
        <p className="mt-3 text-sm text-muted-foreground">Ninguém tem atividade em Fazendo.</p>
      ) : (
        <div className="mt-4 grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
          {people.map((p) => (
            <PersonBlock key={p.id} person={p} canOpen={canOpen} onOpen={onOpen} />
          ))}
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        Todas as atividades em Fazendo, planejadas ou não. O tempo é o do relógio, só dentro do expediente; em atividades feitas
        juntas, cada uma conta o seu.
      </p>
    </Card>
  );
}
