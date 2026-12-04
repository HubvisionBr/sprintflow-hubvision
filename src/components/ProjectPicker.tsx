import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, FolderKanban, PauseCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { readLastProject } from "@/lib/last-project";

type PickerProject = {
  id: string;
  name: string;
  description: string | null;
  status: string | null;
  project_type: string | null;
};

type PickerSprint = {
  project_id: string | null;
  title: string;
  status: string;
  end_date: string | null;
};

// Cada situação tem ícone, cor e fundo próprios, para ativos, concluídos e
// suspensos não parecerem a mesma coisa.
const statusLook: Record<
  string,
  { label: string | null; icon: LucideIcon; tile: string; tag: string; card: string }
> = {
  active: {
    label: null,
    icon: FolderKanban,
    tile: "bg-primary/10 text-primary",
    tag: "",
    card: "bg-card",
  },
  completed: {
    label: "Concluído",
    icon: CheckCircle2,
    tile: "bg-success/10 text-success",
    tag: "border-success/30 bg-success/10 text-success",
    card: "bg-card/60",
  },
  suspended: {
    label: "Suspenso",
    icon: PauseCircle,
    tile: "bg-warning/15 text-warning",
    tag: "border-warning/30 bg-warning/15 text-warning",
    card: "bg-card/60",
  },
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// "2026-10-05" → data local, sem o deslocamento de fuso do new Date(string).
const shortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return format(new Date(y, m - 1, d), "dd 'de' MMM", { locale: ptBR });
};

/**
 * Tela de Sprints/Roadmap quando nenhum projeto está aberto: em vez de adivinhar
 * um projeto ou mostrar uma tela vazia, lista os projetos para escolher, já com
 * o estado das sprints de cada um. O último aberto vem primeiro, como sugestão.
 */
export function ProjectPicker({
  title,
  description,
  to,
}: {
  title: string;
  description: string;
  /** Rota de destino; o projeto escolhido entra como ?project=. */
  to: string;
}) {
  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["project-picker"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("id, name, description, status, project_type")
        .order("name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as PickerProject[];
    },
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ["project-picker-sprints"],
    queryFn: async () => {
      // Uma linha por projeto da sprint (a sprint da equipe conta em cada projeto dela).
      const { data, error } = await supabase
        .from("sprint_projects")
        .select("project_id, sprints(title, status, end_date)");
      if (error) throw error;
      return ((data ?? []) as unknown as { project_id: string; sprints: Omit<PickerSprint, "project_id"> | null }[])
        .filter((r) => r.sprints)
        .map((r) => ({ project_id: r.project_id, ...r.sprints! })) as PickerSprint[];
    },
  });

  const sprintsByProject = useMemo(() => {
    const map = new Map<string, { active: PickerSprint[]; completed: number }>();
    for (const s of sprints) {
      if (!s.project_id) continue;
      const entry = map.get(s.project_id) ?? { active: [], completed: 0 };
      if (s.status === "completed") entry.completed += 1;
      else entry.active.push(s);
      map.set(s.project_id, entry);
    }
    return map;
  }, [sprints]);

  const lastId = readLastProject();
  // Projetos do tipo diário não têm sprints nem roadmap.
  const standard = projects.filter((p) => p.project_type !== "log");
  const isActive = (p: PickerProject) => (p.status ?? "active") === "active";
  const active = standard
    .filter(isActive)
    .sort((a, b) => (a.id === lastId ? -1 : b.id === lastId ? 1 : 0));
  const completed = standard.filter((p) => p.status === "completed");
  const suspended = standard.filter((p) => !isActive(p) && p.status !== "completed");

  const renderCard = (p: PickerProject) => {
    const info = sprintsByProject.get(p.id) ?? { active: [], completed: 0 };
    const current = info.active.length === 1 ? info.active[0] : null;
    const look = statusLook[p.status ?? "active"] ?? statusLook.active;
    const StatusIcon = look.icon;
    const isLast = p.id === lastId;

    return (
      <li key={p.id}>
        <Link
          to={`${to}?project=${p.id}`}
          className={cn(
            "group flex h-full flex-col rounded-xl border border-border p-4 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            look.card
          )}
        >
          <div className="flex items-start gap-3">
            <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", look.tile)}>
              <StatusIcon className="h-5 w-5" />
            </div>
            {/* O título sempre ocupa a altura de duas linhas (uma só fica centralizada),
                para etiqueta, descrição e rodapé caírem na mesma altura em todos os cartões. */}
            <h3 className="flex min-h-[2.75em] min-w-0 flex-1 items-center font-display text-base font-semibold leading-snug">
              <span className="line-clamp-2 break-words">{p.name}</span>
            </h3>
            <ArrowRight className="mt-3 h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
          </div>

          {(isLast || look.label) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {look.label && (
                <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", look.tag)}>
                  {look.label}
                </span>
              )}
              {isLast && (
                <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                  Último aberto
                </span>
              )}
            </div>
          )}

          {/* o flex-1 fica no invólucro: aplicado direto no parágrafo ele esticava a
              caixa e deixava aparecer um pedaço da terceira linha cortada */}
          <div className="mt-2 flex-1">
            <p className="line-clamp-2 break-words text-sm text-muted-foreground">
              {p.description || "Sem descrição."}
            </p>
          </div>

          <div className="mt-4 space-y-0.5 border-t border-border pt-3 text-sm">
            {current ? (
              <p className="break-words">
                <span className="text-muted-foreground">Sprint ativa:</span>{" "}
                <span className="font-medium">{current.title}</span>
                {current.end_date && (
                  <span className="text-muted-foreground"> · até {shortDate(current.end_date)}</span>
                )}
              </p>
            ) : (
              <p className={info.active.length === 0 ? "text-muted-foreground" : "font-medium"}>
                {info.active.length === 0
                  ? "Nenhuma sprint ativa"
                  : plural(info.active.length, "sprint ativa", "sprints ativas")}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {plural(info.completed, "sprint concluída", "sprints concluídas")}
            </p>
          </div>
        </Link>
      </li>
    );
  };

  const grid = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} description={description} />

      {isLoading ? (
        <div className={grid}>
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : standard.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-4 py-14 text-center">
          <h2 className="text-base font-semibold">Nenhum projeto com sprints ainda</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Crie um projeto do tipo padrão para começar a planejar sprints.
          </p>
          <Button asChild className="mt-5">
            <Link to="/dashboard">Ver projetos</Link>
          </Button>
        </div>
      ) : (
        <>
          {active.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-lg font-semibold">Projetos ativos</h2>
                <span className="text-sm tabular-nums text-muted-foreground">{active.length}</span>
              </div>
              <ul className={grid}>{active.map(renderCard)}</ul>
            </section>
          )}

          {/* Concluídos e suspensos lado a lado, cada situação na sua coluna,
              em vez de misturados na mesma grade. Em tela estreita, uma embaixo da outra. */}
          {(completed.length > 0 || suspended.length > 0) && (
            <div className="grid items-start gap-x-6 gap-y-6 lg:grid-cols-2">
              {[
                { title: "Concluídos", list: completed },
                { title: "Suspensos", list: suspended },
              ]
                .filter((col) => col.list.length > 0)
                .map((col) => (
                  <section key={col.title} className="space-y-3">
                    <div className="flex items-baseline gap-2">
                      <h2 className="text-lg font-semibold">{col.title}</h2>
                      <span className="text-sm tabular-nums text-muted-foreground">{col.list.length}</span>
                    </div>
                    <ul className="grid gap-4 sm:grid-cols-2">{col.list.map(renderCard)}</ul>
                  </section>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
