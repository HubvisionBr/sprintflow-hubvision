import { ArrowRight, MessageSquareQuote } from "lucide-react";
import { eventChange, type TaskEvent } from "@/lib/task-events";

/** Verbo de cada tipo de movimentação ("moveu de sprint", "mudou o prazo"…). */
const verbs: Record<string, string> = {
  created: "criou a tarefa em",
  status: "mudou a coluna",
  sprint: "mudou de sprint",
  assignee: "mudou o responsável",
  priority: "mudou a prioridade",
  due_date: "mudou o prazo",
  title: "mudou o título",
  description: "editou a descrição",
  minutes: "mudou o tempo gasto",
  estimate: "mudou o tempo estimado",
  project: "mudou o projeto",
  impediment_opened: "sinalizou impedimento",
  impediment_resolved: "resolveu o impedimento",
  deleted: "excluiu a tarefa",
};

/** Texto de uma movimentação: quem, o quê, de → para e a justificativa. */
export function TaskEventText({ event, who }: { event: TaskEvent; who: string }) {
  const change = eventChange(event);
  return (
    <div className="min-w-0 space-y-1">
      <p className="break-words text-sm">
        <span className="font-medium">{who}</span> {verbs[event.event_type] ?? event.event_type}
        {change && (change.from || change.to) && (
          <>
            {" "}
            {change.from && (
              <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">{change.from}</span>
            )}
            {change.from && change.to && <ArrowRight className="mx-1 inline h-3 w-3 text-muted-foreground" />}
            {change.to && (
              <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-foreground">{change.to}</span>
            )}
          </>
        )}
      </p>
      {event.justification && (
        <p className="flex items-start gap-1.5 rounded-md bg-muted/60 px-2 py-1 text-xs text-muted-foreground">
          <MessageSquareQuote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="whitespace-pre-wrap break-words">{event.justification}</span>
        </p>
      )}
    </div>
  );
}
