import { useMemo, useRef, useState, type RefObject } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Navigate, useSearchParams } from "react-router-dom";
import { LayoutGrid, List, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { HoursCard } from "@/components/manager/HoursCard";
import { LiveCard } from "@/components/manager/LiveCard";
import { ManagerRequestDialog } from "@/components/manager/ManagerRequestDialog";
import { ManagerTaskList } from "@/components/manager/ManagerTaskList";
import { ManagerTaskSheet } from "@/components/manager/ManagerTaskSheet";
import { ProjectCards } from "@/components/manager/ProjectCards";
import { SprintOverview } from "@/components/manager/SprintOverview";
import { SprintSwitcher } from "@/components/manager/SprintSwitcher";
import { StatusCards } from "@/components/manager/StatusCards";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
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
  const filterRef = useRef<HTMLElement>(null);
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
  const visible = useMemo(() => [...filterBucket(scoped, filters.bucket)].sort(topFirst), [scoped, filters.bucket]);
  const projects = useMemo(() => optionsOf(items, (i) => ({ id: i.project_id, label: i.project_name }), "Sem projeto"), [items]);
  const people = useMemo(() => optionsOf(items, (i) => ({ id: i.assignee_id, label: i.assignee_name }), "Sem responsável"), [items]);

  if (!accessPending && !access) return <Navigate to="/dashboard" replace />;

  const set = (patch: Partial<ManagerFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const show = (target: RefObject<HTMLElement>) => {
    setView("list");
    requestAnimationFrame(() => target.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const showList = () => show(listRef);
  const error = sprints.error ?? detail.error;
  const loading = accessPending || sprints.isPending || (!!selected && !sprint);
  // As abas e os cards já mostram o que está ligado; aqui só o que fica escondido.
  const chips: { label: string; off: Partial<ManagerFilters> }[] = [
    ...(filters.scope === "before" ? [{ label: "Antes do planning", off: { scope: "all" as const } }] : []),
    ...(filters.projectId !== "all" ? [{ label: labelOf(projects, filters.projectId), off: { projectId: "all" } }] : []),
    ...(filters.personId !== "all" ? [{ label: labelOf(people, filters.personId), off: { personId: "all" } }] : []),
    ...(filters.day ? [{ label: `Concluídas em ${isoToDisplay(filters.day).slice(0, 5)}`, off: { day: null } }] : []),
    ...(filters.added ? [{ label: `Criadas em ${isoToDisplay(filters.added).slice(0, 5)}`, off: { added: null } }] : []),
  ];
  const shown = view === "list" ? visible : scoped;

  return (
    <AppLayout>
      <div className="space-y-5">
        <PageHeader
          title="Visão do gestor"
          actions={
            <Button onClick={() => setRequesting(true)} data-tour="manager-request">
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
            <Skeleton className="h-14 w-60" />
            <Skeleton className="h-80 w-full" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-7">
              {Array.from({ length: 7 }, (_, i) => (
                <Skeleton key={i} className="h-24" />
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
                onDay={(day) => {
                  setFilters({ ...NO_FILTERS, day });
                  show(filterRef);
                }}
                onAdded={(added) => {
                  setFilters({ ...NO_FILTERS, scope: "unplanned", added });
                  show(filterRef);
                }}
                onUnplanned={() => {
                  setFilters({ ...NO_FILTERS, scope: "unplanned" });
                  show(filterRef);
                }}
              />

              <div data-tour="manager-live" className="empty:hidden">
              <LiveCard
                canOpen={(id) => items.some((i) => i.id === id)}
                onOpen={(id) => setOpenItem(items.find((i) => i.id === id) ?? null)}
              />
              </div>

              {/* O filtro vem antes dos números porque muda todos eles: os cards, a lista e os projetos. */}
              <section ref={filterRef} aria-label="Atividades por situação" className="scroll-mt-20 space-y-4">
                <div className="flex flex-col gap-3 lg:flex-row-reverse lg:items-center lg:justify-between">
                  <div className="flex gap-2">
                    <div className="relative min-w-0 flex-1 sm:w-64">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        className="pl-9"
                        placeholder="Buscar atividade"
                        aria-label="Buscar atividade"
                        value={filters.search}
                        onChange={(e) => set({ search: e.target.value })}
                      />
                    </div>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" className="shrink-0">
                          <SlidersHorizontal className="mr-1.5 h-4 w-4" aria-hidden /> Filtros
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="space-y-4">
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
                        {(scopeCount.before > 0 || filters.scope === "before") && (
                          <FilterSwitch
                            id="manager-before"
                            label={`Só as de antes do planning (${scopeCount.before})`}
                            checked={filters.scope === "before"}
                            onChange={(on) => set({ scope: on ? "before" : "all", added: null })}
                          />
                        )}
                      </PopoverContent>
                    </Popover>
                  </div>
                  <div role="group" aria-label="Planejadas ou não" className="flex rounded-lg bg-secondary p-1 sm:inline-flex">
                    {SCOPES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        aria-pressed={filters.scope === s.value}
                        onClick={() => set({ scope: s.value, added: null })}
                        className={cn(
                          "flex-auto whitespace-nowrap rounded-md px-2 py-1.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4 sm:text-sm",
                          filters.scope === s.value ? "bg-card font-semibold text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {s.label} <span className="tabular-nums">{scopeCount[s.value]}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {chips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {chips.map((c) => (
                      <Chip key={c.label} label={c.label} onClear={() => set(c.off)} />
                    ))}
                    <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => setFilters(NO_FILTERS)}>
                      Limpar filtros
                    </Button>
                  </div>
                )}

                <StatusCards
                  items={scoped}
                  selected={filters.bucket}
                  onSelect={(bucket) => {
                    set({ bucket });
                    if (bucket === "all") setView("list");
                    else showList();
                  }}
                />
              </section>

              <div data-tour="manager-hours">
                <HoursCard sprint={sprint} />
              </div>

              <Card ref={listRef} className="scroll-mt-20 overflow-hidden">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b p-4 sm:px-6">
                  <h2 className="flex-1 text-lg font-semibold">Atividades</h2>
                  <Tabs
                    value={view}
                    onValueChange={(v) => {
                      set({ bucket: "all" });
                      setView(v as "list" | "projects");
                    }}
                  >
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

                {shown.length === 0 ? (
                  <div className="p-10 text-center text-sm text-muted-foreground">
                    <p>{items.length ? "Nenhuma atividade com esses filtros." : "Esta sprint ainda não tem atividades."}</p>
                    {filters.scope !== "all" && scopeCount.all > 0 && (
                      <Button variant="outline" size="sm" className="mt-4" onClick={() => set({ scope: "all", bucket: "all" })}>
                        Procurar em todas ({scopeCount.all})
                      </Button>
                    )}
                  </div>
                ) : view === "list" ? (
                  <ManagerTaskList key={JSON.stringify({ ...filters, search: "" })} items={visible} hidePlanned={filters.scope === "planned"} onOpen={setOpenItem} />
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

const labelOf = (options: Option[], id: string) => options.find(([value]) => value === id)?.[1] ?? "Filtro";

function FilterSwitch({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="cursor-pointer font-normal">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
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
