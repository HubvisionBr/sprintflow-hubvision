import { useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Navigate, useSearchParams } from "react-router-dom";
import { LayoutGrid, List, Plus, Search, X } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { AttentionStrip } from "@/components/manager/AttentionStrip";
import { HoursCard } from "@/components/manager/HoursCard";
import { ManagerRequestDialog } from "@/components/manager/ManagerRequestDialog";
import { ManagerTaskList } from "@/components/manager/ManagerTaskList";
import { ManagerTaskSheet } from "@/components/manager/ManagerTaskSheet";
import { ProjectCards } from "@/components/manager/ProjectCards";
import { SprintOverview } from "@/components/manager/SprintOverview";
import { SprintSwitcher } from "@/components/manager/SprintSwitcher";
import { StatusCards } from "@/components/manager/StatusCards";
import { BUCKET_META } from "@/components/manager/status-meta";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useManagerAccess } from "@/hooks/useManagerAccess";
import { isoToDisplay, toIsoDate } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import {
  NO_FILTERS,
  countPlans,
  defaultSprint,
  fetchManagerSprint,
  fetchManagerSprints,
  filterBucket,
  filterScope,
  type ManagerFilters,
  type ManagerItem,
  type Scope,
} from "@/lib/manager";
import { topFirst } from "@/lib/urgency";
import { cn } from "@/lib/utils";

const REFRESH = 60_000;

const SCOPES: { value: Scope; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "planned", label: "Planejadas" },
  { value: "unplanned", label: "Não planejadas" },
  { value: "before", label: "Antes do planning" },
];

type Option = [id: string, label: string];

/** Opções únicas de um filtro, em ordem alfabética ("none" = sem projeto / sem responsável). */
function optionsOf(items: ManagerItem[], read: (i: ManagerItem) => { id: string | null; label: string | null }, none: string): Option[] {
  const map = new Map<string, string>();
  for (const i of items) {
    const { id, label } = read(i);
    map.set(id ?? "none", id ? label ?? "Sem nome" : none);
  }
  return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
}

/** Tela do Gestor: a sprint em números. Ele só lê e cria pedidos; não altera o que existe. */
export default function ManagerPage() {
  const { data: access, isPending: accessPending } = useManagerAccess();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<"list" | "projects">("list");
  const [filters, setFilters] = useState<ManagerFilters>(NO_FILTERS);
  const [openItem, setOpenItem] = useState<ManagerItem | null>(null);
  const [requesting, setRequesting] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const today = toIsoDate(new Date());

  const sprints = useQuery({
    queryKey: ["manager-sprints"],
    queryFn: fetchManagerSprints,
    enabled: !!access,
    refetchInterval: REFRESH,
    meta: { silent: true },
  });
  const wanted = params.get("sprint");
  const selected = sprints.data?.find((s) => s.id === wanted) ?? defaultSprint(sprints.data ?? []);
  const detail = useQuery({
    queryKey: ["manager-sprint", selected?.id],
    queryFn: () => fetchManagerSprint(selected!.id),
    enabled: !!selected,
    refetchInterval: REFRESH,
    placeholderData: keepPreviousData,
    meta: { silent: true },
  });
  const sprint = detail.data;

  const items = useMemo(() => sprint?.items ?? [], [sprint]);
  const scoped = useMemo(() => filterScope(items, filters), [items, filters]);
  // As contagens dos botões seguem os outros filtros, menos o próprio.
  const scopeCount = useMemo(() => {
    const list = filterScope(items, { ...filters, scope: "all" });
    return { all: list.length, ...countPlans(list) };
  }, [items, filters]);
  const hasBefore = useMemo(() => countPlans(items).before > 0, [items]);
  const visible = useMemo(() => [...filterBucket(scoped, filters.bucket)].sort(topFirst), [scoped, filters.bucket]);
  const projects = useMemo(() => optionsOf(items, (i) => ({ id: i.project_id, label: i.project_name }), "Sem projeto"), [items]);
  const people = useMemo(() => optionsOf(items, (i) => ({ id: i.assignee_id, label: i.assignee_name }), "Sem responsável"), [items]);

  if (!accessPending && !access) return <Navigate to="/dashboard" replace />;

  const set = (patch: Partial<ManagerFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const showList = () => {
    setView("list");
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const error = sprints.error ?? detail.error;
  const loading = accessPending || sprints.isPending || (!!selected && !sprint);
  const filterKey = JSON.stringify(filters);
  const filtered = filterKey !== JSON.stringify(NO_FILTERS);
  const shown = view === "list" ? visible : scoped;

  return (
    <AppLayout>
      <div className="space-y-5">
        <PageHeader
          title="Visão do gestor"
          description="O andamento da sprint em números. Para pedir algo ao time, crie um pedido."
          actions={
            <Button onClick={() => setRequesting(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Novo pedido
            </Button>
          }
        />

        {error && !sprint ? (
          <Card className="p-8 text-center text-sm">
            <p className="text-destructive">{getErrorMessage(error, "Não foi possível carregar a sprint.")}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => {
                sprints.refetch();
                if (selected) detail.refetch();
              }}
            >
              Tentar de novo
            </Button>
          </Card>
        ) : loading ? (
          <div className="space-y-5" aria-busy>
            <Skeleton className="h-16 w-60" />
            <Skeleton className="h-64 w-full" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-28" />
              ))}
            </div>
            <Skeleton className="h-80 w-full" />
          </div>
        ) : !sprint ? (
          <Card className="p-10 text-center">
            <p className="font-medium">Nenhuma sprint ainda</p>
            <p className="mt-1 text-sm text-muted-foreground">Ela aparece aqui assim que o primeiro planning for finalizado.</p>
          </Card>
        ) : (
          <>
            <SprintSwitcher
              sprints={sprints.data ?? []}
              selectedId={selected?.id ?? null}
              onSelect={(id) => {
                setFilters(NO_FILTERS);
                setParams({ sprint: id }, { replace: true });
              }}
            />

            {/* A key refaz a entrada animada ao trocar de sprint; a atualização de cada minuto não passa por aqui. */}
            <div key={sprint.id} className={cn("space-y-5 transition-opacity", detail.isPlaceholderData && "opacity-50")}>
              <SprintOverview
                sprint={sprint}
                today={today}
                day={filters.day}
                onDay={(day) => {
                  setFilters({ ...NO_FILTERS, day });
                  if (day) showList();
                }}
                added={filters.added}
                onAdded={(added) => {
                  setFilters({ ...NO_FILTERS, added });
                  if (added) showList();
                }}
                onScope={(scope) => {
                  setFilters({ ...NO_FILTERS, scope });
                  showList();
                }}
              />

              <AttentionStrip
                items={items}
                onOpen={(bucket) => {
                  setFilters({ ...NO_FILTERS, bucket });
                  showList();
                }}
              />

              <StatusCards
                items={scoped}
                selected={filters.bucket}
                onSelect={(bucket) => {
                  set({ bucket });
                  if (bucket === "all") setView("list");
                  else showList();
                }}
              />

              <HoursCard sprint={sprint} />

              <Card ref={listRef} className="scroll-mt-20 overflow-hidden">
                <div className="space-y-3 border-b p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-semibold">
                      Atividades <span className="font-normal tabular-nums text-muted-foreground">({shown.length})</span>
                    </h2>
                    <Tabs value={view} onValueChange={(v) => setView(v as "list" | "projects")}>
                      <TabsList>
                        <TabsTrigger value="list">
                          <List className="mr-1.5 h-4 w-4" aria-hidden /> Lista
                        </TabsTrigger>
                        <TabsTrigger value="projects">
                          <LayoutGrid className="mr-1.5 h-4 w-4" aria-hidden /> Por projeto
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>

                  <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
                    <div role="group" aria-label="Planejadas ou não" className={cn("shrink-0 rounded-lg bg-secondary p-1 sm:flex", hasBefore ? "grid grid-cols-2" : "flex")}>
                      {SCOPES.filter((s) => s.value !== "before" || hasBefore).map((s) => (
                        <button
                          key={s.value}
                          type="button"
                          aria-pressed={filters.scope === s.value}
                          onClick={() => set({ scope: s.value })}
                          className={cn(
                            "flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            filters.scope === s.value ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {s.label} <span className="tabular-nums opacity-70">{scopeCount[s.value]}</span>
                        </button>
                      ))}
                    </div>
                    <div className="grid flex-1 gap-2 sm:grid-cols-3">
                      <FilterSelect
                        label="Projeto"
                        all="Todos os projetos"
                        value={filters.projectId}
                        options={projects}
                        onChange={(projectId) => set({ projectId })}
                      />
                      <FilterSelect
                        label="Pessoa"
                        all="Todas as pessoas"
                        value={filters.personId}
                        options={people}
                        onChange={(personId) => set({ personId })}
                      />
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <Input
                          className="pl-9"
                          placeholder="Buscar atividade"
                          aria-label="Buscar atividade"
                          value={filters.search}
                          onChange={(e) => set({ search: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {filtered && (
                    <div className="flex flex-wrap items-center gap-2">
                      {filters.bucket !== "all" && view === "list" && (
                        <Chip label={BUCKET_META[filters.bucket].label} onClear={() => set({ bucket: "all" })} />
                      )}
                      {filters.day && (
                        <Chip label={`Concluídas em ${isoToDisplay(filters.day).slice(0, 5)}`} onClear={() => set({ day: null })} />
                      )}
                      {filters.added && (
                        <Chip
                          label={`Não planejadas criadas em ${isoToDisplay(filters.added).slice(0, 5)}`}
                          onClear={() => set({ added: null })}
                        />
                      )}
                      <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => setFilters(NO_FILTERS)}>
                        Limpar filtros
                      </Button>
                    </div>
                  )}
                </div>

                {shown.length === 0 ? (
                  <p className="p-10 text-center text-sm text-muted-foreground">
                    {items.length ? "Nenhuma atividade com esses filtros." : "Esta sprint ainda não tem atividades."}
                  </p>
                ) : view === "list" ? (
                  <ManagerTaskList key={JSON.stringify({ ...filters, search: "" })} items={visible} onOpen={setOpenItem} />
                ) : (
                  <div className="p-4 sm:p-5">
                    <ProjectCards
                      items={scoped}
                      onOpen={(projectId, bucket) => {
                        set({ projectId, bucket });
                        showList();
                      }}
                    />
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
      <ManagerRequestDialog open={requesting} onOpenChange={setRequesting} />
      <ManagerTaskSheet item={openItem} onClose={() => setOpenItem(null)} />
    </AppLayout>
  );
}

function FilterSelect({
  label,
  all,
  value,
  options,
  onChange,
}: {
  label: string;
  all: string;
  value: string;
  options: Option[];
  onChange: (v: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={cn("min-w-0", value !== "all" && "border-primary/50 text-primary")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{all}</SelectItem>
        {options.map(([id, name]) => (
          <SelectItem key={id} value={id}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={`Tirar o filtro ${label}`}
      className="inline-flex h-7 items-center gap-1 rounded-full bg-primary/10 pl-3 pr-2 text-sm font-medium text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label} <X className="h-3.5 w-3.5" aria-hidden />
    </button>
  );
}
