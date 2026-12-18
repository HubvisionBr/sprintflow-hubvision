import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { UserAvatar } from "@/components/UserAvatar";
import { PlanBadge } from "@/components/PlanBadge";
import { TopBadge } from "@/components/TopBadge";
import { TimeSpentLines } from "@/components/TaskClockHint";
import { BUCKET_META } from "@/components/manager/status-meta";
import { bucketOf, fetchManagerTask, managerPlan, type ManagerItem } from "@/lib/manager";
import { getErrorMessage } from "@/lib/errors";
import { BugBadge, priorityLabels, statusLabels } from "@/lib/task-constants";
import { taskKey } from "@/lib/task-key";
import { formatMinutes } from "@/lib/team-week";
import { cn } from "@/lib/utils";

const when = (iso: string) => format(new Date(iso), "dd/MM 'às' HH:mm");

/** Detalhe de uma atividade, só para ler: quem faz, tempo, motivo de parada e o caminho dela. */
export function ManagerTaskSheet({ item, onClose }: { item: ManagerItem | null; onClose: () => void }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["manager-task", item?.id],
    queryFn: () => fetchManagerTask(item!.id),
    enabled: !!item,
    meta: { silent: true },
  });
  if (!item) return null;
  const m = BUCKET_META[bucketOf(item)];
  const code = taskKey(item.task_prefix, item.task_number);

  return (
    <Sheet open onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="pr-6 text-left">
          <SheetDescription className="truncate">
            {code && <span className="font-mono">{code} · </span>}
            {item.project_name}
          </SheetDescription>
          <SheetTitle className="text-lg leading-snug">{item.title}</SheetTitle>
        </SheetHeader>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", m.soft)}>
            <m.icon className="h-3.5 w-3.5" aria-hidden /> {m.one}
          </span>
          <PlanBadge task={item} origin={managerPlan(item)} createdBy={item.created_by_name} />
          <TopBadge task={item} />
          <BugBadge kind={item.kind} />
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
          <Field label="Responsável">
            {item.assignee_id ? (
              <span className="flex items-center gap-2">
                <UserAvatar
                  profile={{ email: item.assignee_name, display_name: item.assignee_name, avatar_url: item.assignee_avatar_url }}
                  className="h-6 w-6 text-[10px]"
                />
                <span className="truncate">{item.assignee_name}</span>
              </span>
            ) : (
              "Sem responsável"
            )}
          </Field>
          <Field label="Importância">{priorityLabels[item.priority] ?? item.priority}</Field>
          <Field label="Tempo gasto">
            <TimeSpentLines informed={item.actual_minutes} clock={item.clock_minutes} />
          </Field>
          <Field label="Estimativa">{item.estimated_minutes ? formatMinutes(item.estimated_minutes) : "Sem estimativa"}</Field>
          {item.completed_at && <Field label="Concluída em">{when(item.completed_at)}</Field>}
          {item.qa_reject_count > 0 && <Field label="Reprovada no teste">{item.qa_reject_count}x</Field>}
        </dl>

        {isPending ? (
          <div className="mt-6 space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : error ? (
          <p className="mt-6 text-sm text-destructive">{getErrorMessage(error, "Não foi possível carregar os detalhes.")}</p>
        ) : (
          data && (
            <div className="mt-6 space-y-6">
              {item.status === "blocked" && data.impediment && <Reason title="Por que está impedida" text={data.impediment} />}
              {item.qa_reject_count > 0 && data.qa_last_reject_reason && (
                <Reason title="Motivo da última reprovação" text={data.qa_last_reject_reason} />
              )}
              {data.description?.trim() && (
                <section>
                  <h3 className="text-sm font-semibold">Descrição</h3>
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-muted-foreground">{data.description.trim()}</p>
                </section>
              )}
              <section>
                <h3 className="text-sm font-semibold">Caminho da atividade</h3>
                <ol className="ml-1 mt-2 space-y-3 border-l pl-4 text-sm">
                  {data.moves.map((mv) => (
                    <Step key={mv.at + mv.to} title={statusLabels[mv.to ?? ""] ?? mv.to ?? ""} dot="bg-primary">
                      {when(mv.at)}
                      {mv.by && ` · ${mv.by}`}
                    </Step>
                  ))}
                  <Step title="Criada" dot="bg-muted-foreground/40">
                    {when(data.created_at)}
                    {item.created_by_name && ` · ${item.created_by_name}`}
                  </Step>
                </ol>
              </section>
            </div>
          )
        )}
      </SheetContent>
    </Sheet>
  );
}

function Step({ title, dot, children }: { title: string; dot: string; children: React.ReactNode }) {
  return (
    <li className="relative">
      <span aria-hidden className={cn("absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full", dot)} />
      <span className="font-medium">{title}</span>
      <span className="block text-xs text-muted-foreground">{children}</span>
    </li>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{children}</dd>
    </div>
  );
}

function Reason({ title, text }: { title: string; text: string }) {
  return (
    <section className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
      <h3 className="text-sm font-semibold text-destructive">{title}</h3>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm">{text}</p>
    </section>
  );
}
