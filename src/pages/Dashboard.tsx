import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { HallOfFame } from "@/components/dashboard/HallOfFame";
import { BugsProjectCard } from "@/components/bugs/BugsProjectCard";
import { InboxProjectCard } from "@/components/dashboard/InboxProjectCard";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import {
  emptyFilters,
  fetchProjectPins,
  fetchProjectStats,
  filterProjects,
  hasFilters,
  lastTouched,
  movePin,
  pinnedInOrder,
  saveProjectPins,
  shiftPin,
  sortLabels,
  sortProjects,
  togglePin,
  type ProjectFilters,
  type ProjectKind,
  type ProjectScope,
  type ProjectSort,
} from "@/lib/project-pins";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isRetiredAccount } from "@/lib/accounts";
import { profileLabel, useProfiles, type Profile } from "@/hooks/useProfiles";
import { UserAvatar } from "@/components/UserAvatar";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { MASCOTS_ENABLED, MascotOption, ProjectMascot, useMascotCount } from "@/components/ProjectMascot";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  FolderKanban,
  Plus,
  MoreVertical,
  Pencil,
  Trash2,
  Users,
  CheckCircle2,
  PauseCircle,
  RotateCcw,
  ListChecks,
  Star,
  Search,
  X,
  Zap,
  Ban,
  CalendarClock,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { notifyError } from "@/lib/errors";
import { projectSchema, firstZodMessage } from "@/lib/validation";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { cn, formatRelativeTime } from "@/lib/utils";

type ProjectMember = {
  user_id: string;
  profiles?: { id: string; email: string | null } | null;
};
type ProjectStatus = "active" | "completed" | "suspended";
type ProjectType = "standard" | "log";
type Project = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string | null;

  user_id: string;
  status: ProjectStatus;
  project_type: ProjectType;
  /** Mascote escolhido para o projeto; null enquanto ninguém escolheu. */
  mascot?: number | null;
  project_members: ProjectMember[];
};

// Com mascotes, a grade ganha espaço entre as linhas para o boneco em cima do cartão.
const projectGrid = MASCOTS_ENABLED
  ? "grid gap-x-4 gap-y-12 pt-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
  : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

const LOCAL_MASCOTS_KEY = "sprintflow:project-mascots";
// Preferências da tela guardadas só neste navegador (comodidade; nada depende delas).
const SCOPE_KEY = "sprintflow:projetos-escopo";
const SORT_KEY = "sprintflow:projetos-ordem";

function readPref<T extends string>(key: string, allowed: readonly T[]): T | null {
  try {
    const v = window.localStorage.getItem(key);
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : null;
  } catch {
    return null;
  }
}
function writePref(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* armazenamento indisponível: vale só até recarregar */
  }
}

export default function Dashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [createOpen, setCreateOpen] = useState(false);
  const [newProject, setNewProject] = useState({
    name: "",
    description: "",
    project_type: "standard" as ProjectType,
  });
  const [selectedMembers, setSelectedMembers] = useState<Profile[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const debouncedSearch = useDebouncedValue(memberSearch, 350);
  const [editing, setEditing] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const { data: isAdmin } = useIsAdmin();

  // Filtros. O Admin vê todos os projetos do workspace: por padrão, só os dele.
  const defaultScope: ProjectScope = isAdmin ? "mine" : "all";
  const [scopeChoice, setScopeChoice] = useState<ProjectScope | null>(() =>
    readPref<ProjectScope>(SCOPE_KEY, ["all", "mine"])
  );
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<ProjectKind>("all");
  const [attention, setAttention] = useState(false);
  const [sort, setSortState] = useState<ProjectSort>(
    () => readPref<ProjectSort>(SORT_KEY, ["recent", "name", "newest"]) ?? "recent"
  );
  const scope: ProjectScope = isAdmin ? scopeChoice ?? defaultScope : "all";
  const filters: ProjectFilters = { search, scope, kind, attention };
  const filtering = hasFilters(filters, defaultScope);
  const setScope = (v: ProjectScope) => {
    setScopeChoice(v);
    writePref(SCOPE_KEY, v);
  };
  const setSort = (v: ProjectSort) => {
    setSortState(v);
    writePref(SORT_KEY, v);
  };
  const clearFilters = () => {
    const base = emptyFilters(defaultScope);
    setSearch(base.search);
    setKind(base.kind);
    setAttention(base.attention);
    if (isAdmin) setScope(defaultScope);
  };

  // Profiles visible to me (myself + members of my shared projects) — used for avatar labels
  const { data: profiles = [] } = useProfiles();

  // Search results for the invite picker (requires >= 2 chars)
  const { data: searchResults = [], isFetching: searching } = useQuery({
    queryKey: ["search-profiles", debouncedSearch],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("search_profiles", { _search: debouncedSearch });
      if (error) throw error;
      return ((data ?? []) as Profile[]).filter((p) => !isRetiredAccount(p.email));
    },
    enabled: debouncedSearch.trim().length >= 2,
  });

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("*, project_members(user_id, profiles!project_members_user_id_profiles_fkey(id, email))")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Project[];
    },
  });

  // Números de cada card (abertas, atrasadas, impedidas, sprint em andamento, último
  // movimento) numa consulta só no banco. Sem a migration, os cards ficam sem os números.
  const statsQuery = useQuery({
    queryKey: ["project-card-stats"],
    queryFn: fetchProjectStats,
    meta: { silent: true },
    retry: false,
  });
  const stats = useMemo(
    () => new Map((statsQuery.data ?? []).map((st) => [st.project_id, st])),
    [statsQuery.data]
  );
  const lastTouchedAt = (p: Project) => lastTouched(p, stats.get(p.id));

  // Projetos fixados da pessoa (em qualquer computador). Sem a migration, a estrela some.
  const pinsKey = ["project-pins", user?.id];
  const pinsQuery = useQuery({
    queryKey: pinsKey,
    queryFn: fetchProjectPins,
    enabled: !!user?.id,
    meta: { silent: true },
    retry: false,
  });
  const pinsAvailable = pinsQuery.isSuccess;
  const pins = pinsQuery.data ?? [];
  const savePins = useMutation({
    mutationFn: saveProjectPins,
    // Muda na hora; se o banco recusar, volta como estava.
    onMutate: async (ids: string[]) => {
      await queryClient.cancelQueries({ queryKey: pinsKey });
      const previous = queryClient.getQueryData<string[]>(pinsKey);
      queryClient.setQueryData(pinsKey, ids);
      return { previous };
    },
    onError: (e, _ids, ctx) => {
      queryClient.setQueryData(pinsKey, ctx?.previous);
      notifyError(e, "Não foi possível salvar os projetos fixados.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: pinsKey }),
  });

  // Arrastar um fixado para mudar a ordem.
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  // Índice O(1) em vez de varrer a lista de perfis a cada avatar renderizado
  const profileIndex = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const profileById = (uid: string) => profileIndex.get(uid);


  const mascotCount = useMascotCount();

  // Reserva local das escolhas de mascote. Enquanto a coluna `mascot` não existir no
  // banco, a escolha fica guardada só neste navegador; quando a coluna existir, o que
  // estiver gravado no projeto passa a valer.
  const [localMascots, setLocalMascots] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(LOCAL_MASCOTS_KEY) ?? "{}") ?? {};
    } catch {
      return {};
    }
  });
  const chosenMascot = (p: Project) => p.mascot ?? localMascots[p.id] ?? null;

  // Um mascote por projeto, sem repetir entre ativos, concluídos e suspensos.
  // Quem já escolheu fica com o seu; os demais recebem, do projeto mais antigo ao mais
  // novo, o primeiro personagem ainda livre. Só há repetição se existirem mais projetos
  // do que personagens.
  const mascotOf = useMemo(() => {
    const result = new Map<string, number>();
    if (mascotCount === 0) return result;
    const ordered = [...projects].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    const taken = new Set<number>();
    for (const p of ordered) {
      const chosen = chosenMascot(p);
      if (chosen != null && chosen < mascotCount && !taken.has(chosen)) {
        result.set(p.id, chosen);
        taken.add(chosen);
      }
    }
    let next = 0;
    ordered.forEach((p, i) => {
      if (result.has(p.id)) return;
      while (next < mascotCount && taken.has(next)) next++;
      const pickIndex = next < mascotCount ? next : i % mascotCount;
      result.set(p.id, pickIndex);
      taken.add(pickIndex);
    });
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, mascotCount, localMascots]);

  const [mascotPickerFor, setMascotPickerFor] = useState<string | null>(null);

  // O mascote é do projeto: fica gravado nele e continua o mesmo em qualquer situação
  // (ativo, suspenso ou concluído) e para todo mundo que abre o projeto.
  const setMascot = useMutation({
    mutationFn: async ({ id, mascot }: { id: string; mascot: number }) => {
      const { error } = await supabase.from("projects").update({ mascot }).eq("id", id);
      if (!error) return { savedLocally: false };
      // coluna ainda não criada no banco: guarda a escolha neste navegador
      if (error.code === "PGRST204" || error.code === "42703") {
        setLocalMascots((prev) => {
          const next = { ...prev, [id]: mascot };
          try {
            window.localStorage.setItem(LOCAL_MASCOTS_KEY, JSON.stringify(next));
          } catch {
            /* armazenamento indisponível: vale só até recarregar */
          }
          return next;
        });
        return { savedLocally: true };
      }
      throw error;
    },
    onMutate: () => setMascotPickerFor(null),
    onSuccess: ({ savedLocally }) => {
      if (savedLocally) {
        toast.message("Mascote salvo só neste navegador", {
          description: "Para valer para todo o time, falta aplicar a migração da coluna mascot no banco.",
        });
      }
    },
    onError: (e) => notifyError(e, "Não foi possível salvar o mascote do projeto."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["projects"] }),
  });

  const resetCreate = () => {
    setNewProject({ name: "", description: "", project_type: "standard" });
    setSelectedMembers([]);
    setMemberSearch("");
  };

  const createProject = useMutation({
    mutationFn: async (data: { name: string; description: string; project_type: ProjectType }) => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      const parsed = projectSchema.safeParse(data);
      if (!parsed.success) throw new Error(firstZodMessage(parsed.error));
      const { data: projData, error: projErr } = await supabase
        .from("projects")
        .insert({
          name: parsed.data.name,
          description: parsed.data.description || null,
          project_type: data.project_type,
          user_id: user.id,
        })
        .select()
        .single();
      if (projErr) throw projErr;

      const extras = selectedMembers.filter((m) => m.id !== user.id);
      if (extras.length > 0) {
        const rows = extras.map((m) => ({ project_id: projData.id, user_id: m.id }));
        const { error: memErr } = await supabase.from("project_members").insert(rows);
        if (memErr) throw memErr;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setCreateOpen(false);
      resetCreate();
      toast.success("Projeto criado!");
    },
    onError: (e) => notifyError(e, "Não foi possível criar o projeto."),
  });

  const updateProject = useMutation({
    mutationFn: async (p: Project) => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      const parsed = projectSchema.safeParse({ name: p.name, description: p.description ?? "" });
      if (!parsed.success) throw new Error(firstZodMessage(parsed.error));
      const { error: updErr } = await supabase
        .from("projects")
        .update({ name: parsed.data.name, description: parsed.data.description || null })
        .eq("id", p.id);
      if (updErr) throw updErr;

      // Mexe só na diferença. Apagar todo mundo e reinserir quebrava para quem não é o dono:
      // a RLS barrava o DELETE sem erro (0 linhas) e o INSERT batia em "duplicate key",
      // então ninguém novo entrava.
      const current = new Set((p.project_members ?? []).map((m) => m.user_id));
      const wanted = new Set(selectedMembers.map((m) => m.id).filter((id) => id !== user.id));
      // Quem edita, o dono do projeto e as contas old_ (escondidas da lista) nunca saem por aqui.
      const toRemove = [...current].filter(
        (id) =>
          id !== user.id && id !== p.user_id && !wanted.has(id) && !isRetiredAccount(profileById(id)?.email)
      );
      const toAdd = [...wanted].filter((id) => !current.has(id));

      if (toRemove.length > 0) {
        const { data: removed, error: delErr } = await supabase
          .from("project_members")
          .delete()
          .eq("project_id", p.id)
          .in("user_id", toRemove)
          .select("user_id");
        if (delErr) throw delErr;
        if ((removed?.length ?? 0) < toRemove.length) {
          throw new Error("Você não tem permissão para remover membros deste projeto.");
        }
      }

      if (toAdd.length > 0) {
        const rows = toAdd.map((id) => ({ project_id: p.id, user_id: id }));
        const { error: insErr } = await supabase
          .from("project_members")
          .upsert(rows, { onConflict: "project_id,user_id", ignoreDuplicates: true });
        if (insErr) throw insErr;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setEditing(null);
      setSelectedMembers([]);
      setMemberSearch("");
      toast.success("Projeto atualizado!");
    },
    onError: (e) => notifyError(e, "Não foi possível atualizar o projeto."),
  });

  const deleteProject = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("projects").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setDeleting(null);
      toast.success("Projeto excluído!");
    },
    onError: (e) => notifyError(e, "Não foi possível excluir o projeto."),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: ProjectStatus }) => {
      const { error } = await supabase.from("projects").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      const label =
        v.status === "completed" ? "concluído" : v.status === "suspended" ? "suspenso" : "reativado";
      toast.success(`Projeto ${label}!`);
    },
    onError: (e) => notifyError(e, "Não foi possível atualizar o status."),
  });

  const addMember = (p: Profile) => {
    if (p.id === user?.id) return;
    setSelectedMembers((prev) =>
      prev.some((m) => m.id === p.id) ? prev : [...prev, p]
    );
    setMemberSearch("");
  };

  const removeMember = (uid: string) =>
    setSelectedMembers((prev) => prev.filter((m) => m.id !== uid));

  const handleEditClick = (project: Project) => {
    setEditing(project);
    const members = (project.project_members ?? [])
      .filter((m) => m.user_id !== user?.id && !isRetiredAccount(profileById(m.user_id)?.email))
      .map((m) => {
        const profile = profileById(m.user_id);
        return { id: m.user_id, email: profile?.email ?? null } as Profile;
      });
    setSelectedMembers(members);
    setMemberSearch("");
  };


  return (
    <AppLayout>
        <PageHeader
          className="mb-6"
          title="Meus projetos"
          description="Fixe os projetos que você mais usa e abra um para ver as sprints e o roadmap."
          actions={
            <>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">
                  <Users className="mr-2 h-4 w-4" /> Equipe
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[480px]">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-primary" /> Equipe
                  </DialogTitle>
                </DialogHeader>
                <div className="py-2">
                  <p className="text-xs text-muted-foreground mb-3">
                    {profiles.length} {profiles.length === 1 ? "pessoa cadastrada" : "pessoas cadastradas"}
                  </p>
                  <div className="max-h-[60vh] overflow-y-auto divide-y divide-border rounded-lg border border-border">
                    {profiles.length === 0 ? (
                      <p className="p-4 text-sm text-muted-foreground text-center">Nenhum usuário visível.</p>
                    ) : (
                      profiles
                        .slice()
                        .sort((a, b) => profileLabel(a).localeCompare(profileLabel(b)))
                        .map((p) => (
                          <div key={p.id} className="flex items-center gap-3 p-3 hover:bg-muted/40 transition-colors">
                            <UserAvatar profile={p} className="h-9 w-9" />
                            <div className="min-w-0">
                              <div className="text-sm truncate">{profileLabel(p, "Sem email")}</div>
                              {p.display_name && <div className="text-xs text-muted-foreground truncate">{p.email}</div>}
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              </DialogContent>
            </Dialog>

          <Dialog
            open={createOpen}
            onOpenChange={(o) => {
              setCreateOpen(o);
              if (!o) resetCreate();
            }}
          >
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" /> Novo projeto
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>Novo projeto</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label htmlFor="project-name">Nome do projeto</Label>
                  <Input
                    id="project-name"
                    placeholder="Ex: Lançamento Q1"
                    value={newProject.name}
                    onChange={(e) =>
                      setNewProject({ ...newProject, name: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="project-description">Descrição</Label>
                  <Textarea
                    id="project-description"
                    placeholder="Sobre o que é este projeto?"
                    value={newProject.description}
                    onChange={(e) =>
                      setNewProject({ ...newProject, description: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Tipo de projeto</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewProject({ ...newProject, project_type: "standard" })}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        newProject.project_type === "standard"
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-secondary"
                      }`}
                    >
                      <p className="text-sm font-medium">Padrão</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Sprints e quadro kanban.</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewProject({ ...newProject, project_type: "log" })}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        newProject.project_type === "log"
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-secondary"
                      }`}
                    >
                      <p className="text-sm font-medium">Diário de atividades</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Sem sprints — só registrar o que foi feito e o tempo gasto.
                      </p>
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Users className="h-4 w-4" /> Equipe (opcional)
                  </Label>
                  <Input
                    placeholder="Buscar por email (mín. 2 caracteres)..."
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                  />
                  {memberSearch.trim().length >= 2 && (
                    <div className="border rounded-lg max-h-36 overflow-y-auto bg-muted/20">
                      {searching ? (
                        <p className="text-xs text-muted-foreground p-3">Buscando...</p>
                      ) : searchResults.filter((p) => !selectedMembers.some((m) => m.id === p.id)).length === 0 ? (
                        <p className="text-xs text-muted-foreground p-3">Nenhum usuário encontrado.</p>
                      ) : (
                        searchResults
                          .filter((p) => !selectedMembers.some((m) => m.id === p.id))
                          .map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => addMember(p)}
                              className="w-full text-left text-sm p-2 hover:bg-secondary transition-colors truncate"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <UserAvatar profile={p} className="h-6 w-6 text-[10px]" />
                                <span className="truncate">{profileLabel(p)}</span>
                                {p.display_name && <span className="truncate text-xs text-muted-foreground">{p.email}</span>}
                              </span>
                            </button>
                          ))
                      )}
                    </div>
                  )}
                  {selectedMembers.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {selectedMembers.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 text-primary px-2.5 py-1 text-xs"
                        >
                          {profileLabel(profileById(m.id) ?? m, m.id)}
                          <button
                            type="button"
                            onClick={() => removeMember(m.id)}
                            className="hover:text-destructive"
                            aria-label="Remover membro"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="ghost" onClick={() => setCreateOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  onClick={() => createProject.mutate(newProject)}
                  disabled={!newProject.name || createProject.isPending}
                >
                  {createProject.isPending ? "Criando..." : "Criar projeto"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
            </>
          }
        />

        {isLoading ? (
          <div className={projectGrid}>
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-52 rounded-xl" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center bg-card rounded-xl border border-dashed border-border">
            <h3 className="text-xl font-semibold mb-2">Nenhum projeto encontrado</h3>
            <p className="text-muted-foreground max-w-sm mb-6 text-sm">
              Você ainda não criou ou foi convidado para nenhum projeto.
            </p>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Novo projeto
            </Button>
          </div>
        ) : (() => {
          const grouped = {
            active: projects.filter((p) => (p.status ?? "active") === "active"),
            completed: projects.filter((p) => p.status === "completed"),
            suspended: projects.filter((p) => p.status === "suspended"),
          };

          const renderCard = (project: Project, inPinned = false) => {
            const pinned = pins.includes(project.id);
            const pinIndex = pins.indexOf(project.id);
            const st = stats.get(project.id);
            const touched = lastTouchedAt(project);
            const draggable = inPinned && pinsAvailable;
            const members = (project.project_members ?? []).filter(
              (m) => !isRetiredAccount(profileById(m.user_id)?.email)
            );
            const visible = members.slice(0, 3);
            const overflow = members.length - visible.length;
            const currentStatus = (project.status ?? "active") as ProjectStatus;
            return (
              <Card
                key={project.id}
                onClick={() =>
                  navigate(
                    project.project_type === "log"
                      ? `/log?project=${project.id}`
                      : `/sprints?project=${project.id}`
                  )
                }
                draggable={draggable}
                onDragStart={
                  draggable
                    ? (e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", project.id);
                        setDragId(project.id);
                      }
                    : undefined
                }
                onDragOver={
                  draggable
                    ? (e) => {
                        if (!dragId || dragId === project.id) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverId !== project.id) setDragOverId(project.id);
                      }
                    : undefined
                }
                onDragLeave={draggable ? () => setDragOverId((cur) => (cur === project.id ? null : cur)) : undefined}
                onDrop={
                  draggable
                    ? (e) => {
                        e.preventDefault();
                        const from = dragId ?? e.dataTransfer.getData("text/plain");
                        setDragId(null);
                        setDragOverId(null);
                        if (from && from !== project.id) savePins.mutate(movePin(pins, from, project.id));
                      }
                    : undefined
                }
                onDragEnd={
                  draggable
                    ? () => {
                        setDragId(null);
                        setDragOverId(null);
                      }
                    : undefined
                }
                className={cn(
                  "group relative flex h-full cursor-pointer flex-col transition-[border-color,opacity,box-shadow] hover:border-primary",
                  currentStatus !== "active" && "bg-card/60",
                  draggable && "active:cursor-grabbing",
                  dragId === project.id && "opacity-50",
                  dragOverId === project.id && "border-primary ring-2 ring-primary/30"
                )}
              >
                {/* Mascote do projeto, sentado na borda de cima do cartão. Clicar nele abre a
                    escolha; o clique não pode vazar para o cartão, que abriria o projeto. */}
                {MASCOTS_ENABLED && (
                <Popover
                  open={mascotPickerFor === project.id}
                  onOpenChange={(o) => setMascotPickerFor(o ? project.id : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Escolher o mascote de ${project.name}`}
                      className="absolute bottom-full right-10 -mb-px flex cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ProjectMascot
                        seed={project.id}
                        slot={mascotOf.get(project.id)}
                        status={currentStatus}
                        lastTouchedAt={lastTouchedAt(project)}
                      />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="end"
                    className="max-h-[70vh] w-auto max-w-[18rem] overflow-y-auto p-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <p className="mb-2 text-sm font-medium">Mascote do projeto</p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {Array.from({ length: mascotCount }, (_, i) => {
                        const current = mascotOf.get(project.id) === i;
                        const usedBy = projects.find(
                          (other) => other.id !== project.id && mascotOf.get(other.id) === i
                        );
                        return (
                          <button
                            key={i}
                            type="button"
                            aria-pressed={current}
                            aria-label={`Mascote ${i + 1}${usedBy ? `, já é de ${usedBy.name}` : ""}`}
                            title={usedBy ? `Já é o mascote de ${usedBy.name}` : undefined}
                            disabled={!!usedBy}
                            onClick={() => setMascot.mutate({ id: project.id, mascot: i })}
                            className={`relative flex h-16 w-14 items-end justify-center rounded-lg border pb-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                              current
                                ? "border-primary bg-primary/10"
                                : usedBy
                                  ? "cursor-not-allowed border-border opacity-35"
                                  : "border-border hover:border-primary"
                            }`}
                          >
                            <MascotOption index={i} />
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Os apagados já são de outro projeto.
                    </p>
                  </PopoverContent>
                </Popover>
                )}
                <CardHeader className="pb-3 flex-grow">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                        currentStatus === "completed"
                          ? "bg-success/10 text-success"
                          : currentStatus === "suspended"
                            ? "bg-warning/15 text-warning"
                            : "bg-primary/10 text-primary"
                      }`}
                    >
                      {currentStatus === "completed" ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : currentStatus === "suspended" ? (
                        <PauseCircle className="h-5 w-5" />
                      ) : project.project_type === "log" ? (
                        <ListChecks className="h-5 w-5" />
                      ) : (
                        <FolderKanban className="h-5 w-5" />
                      )}
                    </div>
                    <CardTitle className="font-display text-lg leading-tight line-clamp-2 break-words flex-1 min-w-0 pt-1.5">
                      {project.name}
                    </CardTitle>
                    <div className="-mr-2 -mt-1 flex shrink-0 items-center">
                      {pinsAvailable && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-pressed={pinned}
                          aria-label={pinned ? `Desafixar ${project.name}` : `Fixar ${project.name} no topo`}
                          title={pinned ? "Desafixar" : "Fixar no topo"}
                          onClick={(e) => {
                            e.stopPropagation();
                            savePins.mutate(togglePin(pins, project.id));
                          }}
                          className={cn(
                            "h-8 w-8",
                            pinned
                              ? "text-primary hover:text-primary"
                              : "text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                          )}
                        >
                          <Star className={cn("h-4 w-4", pinned && "fill-current")} />
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                          <Button variant="ghost" size="icon" aria-label="Ações do projeto" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                          {pinsAvailable && (
                            <>
                              <DropdownMenuItem onSelect={() => savePins.mutate(togglePin(pins, project.id))}>
                                <Star className="mr-2 h-4 w-4" /> {pinned ? "Desafixar" : "Fixar no topo"}
                              </DropdownMenuItem>
                              {inPinned && pinIndex > 0 && (
                                <DropdownMenuItem onSelect={() => savePins.mutate(shiftPin(pins, project.id, -1))}>
                                  <ArrowLeft className="mr-2 h-4 w-4" /> Mover para antes
                                </DropdownMenuItem>
                              )}
                              {inPinned && pinIndex >= 0 && pinIndex < pins.length - 1 && (
                                <DropdownMenuItem onSelect={() => savePins.mutate(shiftPin(pins, project.id, 1))}>
                                  <ArrowRight className="mr-2 h-4 w-4" /> Mover para depois
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                            </>
                          )}
                          <DropdownMenuItem onSelect={(e) => { e.preventDefault(); handleEditClick(project); }}>
                            <Pencil className="mr-2 h-4 w-4" /> Editar projeto
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {currentStatus !== "active" && (
                            <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setStatus.mutate({ id: project.id, status: "active" }); }}>
                              <RotateCcw className="mr-2 h-4 w-4" /> Reativar projeto
                            </DropdownMenuItem>
                          )}
                          {currentStatus !== "completed" && (
                            <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setStatus.mutate({ id: project.id, status: "completed" }); }}>
                              <CheckCircle2 className="mr-2 h-4 w-4 text-success" /> Marcar como concluído
                            </DropdownMenuItem>
                          )}
                          {currentStatus !== "suspended" && (
                            <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setStatus.mutate({ id: project.id, status: "suspended" }); }}>
                              <PauseCircle className="mr-2 h-4 w-4 text-warning" /> Suspender projeto
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={(e) => { e.preventDefault(); setDeleting(project); }}>
                            <Trash2 className="mr-2 h-4 w-4" /> Excluir projeto
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 empty:hidden">
                    {project.project_type === "log" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                        <ListChecks className="h-3 w-3" /> Diário
                      </span>
                    )}
                    {currentStatus === "completed" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                        <CheckCircle2 className="h-3 w-3" /> Concluído
                      </span>
                    )}
                    {currentStatus === "suspended" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
                        <PauseCircle className="h-3 w-3" /> Suspenso
                      </span>
                    )}
                  </div>
                  {project.description && (
                    <p className="mt-2 line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground">
                      {project.description}
                    </p>
                  )}
                  {st?.sprint_title && st.sprint_total > 0 && (
                    <div className="mt-3 space-y-1.5" title="Tarefas deste projeto na sprint em andamento">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                          <Zap className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span className="truncate">{st.sprint_title}</span>
                        </span>
                        <span className="shrink-0 font-medium tabular-nums">
                          {st.sprint_done}/{st.sprint_total}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-primary transition-[width]"
                          style={{ width: `${Math.round((st.sprint_done / st.sprint_total) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </CardHeader>                <CardFooter className="flex items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    {st && (
                      <span className="tabular-nums">
                        <span className="font-semibold text-foreground">{st.open_count}</span>{" "}
                        {st.open_count === 1 ? "aberta" : "abertas"}
                      </span>
                    )}
                    {st && st.overdue_count > 0 && (
                      <span className="inline-flex items-center gap-1 font-medium tabular-nums text-destructive">
                        <CalendarClock className="h-3.5 w-3.5" />
                        {st.overdue_count} {st.overdue_count === 1 ? "atrasada" : "atrasadas"}
                      </span>
                    )}
                    {st && st.blocked_count > 0 && (
                      <span className="inline-flex items-center gap-1 font-medium tabular-nums text-destructive">
                        <Ban className="h-3.5 w-3.5" />
                        {st.blocked_count} {st.blocked_count === 1 ? "impedida" : "impedidas"}
                      </span>
                    )}
                    {touched && (
                      <span title={`Mexido por último: ${format(new Date(touched), "dd MMM, yyyy HH:mm", { locale: ptBR })}`}>
                        {formatRelativeTime(touched)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center -space-x-2 overflow-hidden">
                    {visible.map((m) => {
                      const profile = profileById(m.user_id);
                      return (
                        <UserAvatar
                          key={m.user_id}
                          profile={profile}
                          title={profile ? profileLabel(profile) : "Membro"}
                          className="ring-2 ring-card"
                        />
                      );
                    })}
                    {overflow > 0 && (
                      <div className="inline-flex h-7 w-7 rounded-full ring-2 ring-card bg-muted items-center justify-center text-xs font-semibold text-muted-foreground">
                        +{overflow}
                      </div>
                    )}
                  </div>
                </CardFooter>
              </Card>
            );
          };

          const statsFor = { userId: user?.id, stats };
          const activePinned = filterProjects(pinnedInOrder(grouped.active, pins), filters, { ...statsFor, applyScope: false });
          const activeRest = sortProjects(
            filterProjects(
              grouped.active.filter((p) => !pins.includes(p.id)),
              filters,
              { ...statsFor, applyScope: true }
            ),
            sort,
            stats
          );
          const listFor = (list: Project[]) =>
            sortProjects(filterProjects(list, filters, { ...statsFor, applyScope: true }), sort, stats);
          const hasLog = projects.some((p) => p.project_type === "log");

          const emptyState = (label: string) => (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/50 py-14 text-center">
              <p className="text-sm text-muted-foreground">
                {filtering ? "Nenhum projeto com esses filtros." : `Nenhum projeto ${label}.`}
              </p>
              {filtering && (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              )}
            </div>
          );

          const sectionTitle = (id: string, title: string, extra?: React.ReactNode) => (
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id={id} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {title}
              </h2>
              {extra}
            </div>
          );

          return (
            <Tabs defaultValue="active" className="w-full">
              <div className="mb-6 space-y-3">
                <TabsList className="self-start">
                  <TabsTrigger value="active" className="gap-2">
                    Ativos
                    <span className="font-semibold tabular-nums text-primary">{grouped.active.length}</span>
                  </TabsTrigger>
                  <TabsTrigger value="completed" className="gap-2">
                    Concluídos
                    <span className="font-semibold tabular-nums text-success">{grouped.completed.length}</span>
                  </TabsTrigger>
                  <TabsTrigger value="suspended" className="gap-2">
                    Suspensos
                    <span className="font-semibold tabular-nums text-warning">{grouped.suspended.length}</span>
                  </TabsTrigger>
                </TabsList>

                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar projeto"
                      aria-label="Buscar projeto"
                      className="h-9 pl-8 pr-8"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch("")}
                        aria-label="Limpar busca"
                        className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {/* No celular, os filtros ficam numa linha que rola de lado. */}
                  <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:contents">
                  {isAdmin && (
                    <Select value={scope} onValueChange={(v) => setScope(v as ProjectScope)}>
                      <SelectTrigger className="h-9 shrink-0 w-[180px] text-sm" aria-label="Quais projetos">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mine">Só os meus</SelectItem>
                        <SelectItem value="all">Todos os projetos</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  {hasLog && (
                    <Select value={kind} onValueChange={(v) => setKind(v as ProjectKind)}>
                      <SelectTrigger className="h-9 shrink-0 w-[170px] text-sm" aria-label="Tipo de projeto">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos os tipos</SelectItem>
                        <SelectItem value="standard">Com sprints</SelectItem>
                        <SelectItem value="log">Diário</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    aria-pressed={attention}
                    onClick={() => setAttention((v) => !v)}
                    className={cn(
                      "h-9 shrink-0",
                      attention && "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15 hover:text-destructive"
                    )}
                    title="Só projetos com tarefa atrasada ou impedida"
                  >
                    <AlertTriangle className="mr-2 h-4 w-4" /> Atrasados ou impedidos
                  </Button>
                  {filtering && (
                    <Button variant="ghost" size="sm" className="h-9 shrink-0" onClick={clearFilters}>
                      Limpar filtros
                    </Button>
                  )}
                  <Select value={sort} onValueChange={(v) => setSort(v as ProjectSort)}>
                    <SelectTrigger className="h-9 shrink-0 w-[200px] text-sm sm:ml-auto" aria-label="Ordenar">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {(Object.keys(sortLabels) as ProjectSort[]).map((k) => (
                        <SelectItem key={k} value={k}>
                          {sortLabels[k]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  </div>
                </div>
              </div>

              <TabsContent value="active" className="mt-0 space-y-8">
                {/* Fixados: Bugs e Backlog sem projeto sempre primeiro, depois os da pessoa. */}
                {(!filtering || activePinned.length > 0) && (
                  <section aria-labelledby="projetos-fixados">
                    {sectionTitle(
                      "projetos-fixados",
                      "Fixados",
                      activePinned.length > 1 ? (
                        <p className="hidden text-xs text-muted-foreground sm:block">Arraste os cards para mudar a ordem</p>
                      ) : undefined
                    )}
                    <div className={projectGrid}>
                      {!filtering && <BugsProjectCard />}
                      {!filtering && <InboxProjectCard />}
                      {activePinned.map((p) => renderCard(p, true))}
                      {!filtering && pinsAvailable && pins.length === 0 && (
                        <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-6 text-center">
                          <Star className="h-5 w-5 text-muted-foreground" />
                          <p className="text-sm text-muted-foreground">
                            Fixe aqui os projetos que você mais usa: clique na estrela de um projeto.
                          </p>
                        </div>
                      )}
                    </div>
                  </section>
                )}

                <section aria-labelledby="projetos-todos">
                  {sectionTitle(
                    "projetos-todos",
                    activePinned.length > 0 ? "Outros projetos" : "Projetos",
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {activeRest.length} {activeRest.length === 1 ? "projeto" : "projetos"}
                    </p>
                  )}
                  {activeRest.length === 0 ? (
                    emptyState(pins.length > 0 ? "além dos fixados" : "ativo")
                  ) : (
                    <div className={projectGrid}>{activeRest.map((p) => renderCard(p))}</div>
                  )}
                </section>
              </TabsContent>
              <TabsContent value="completed" className="mt-0">
                {(() => {
                  const list = listFor(grouped.completed);
                  return list.length === 0 ? (
                    emptyState("concluído")
                  ) : (
                    <div className={projectGrid}>{list.map((p) => renderCard(p))}</div>
                  );
                })()}
              </TabsContent>
              <TabsContent value="suspended" className="mt-0">
                {(() => {
                  const list = listFor(grouped.suspended);
                  return list.length === 0 ? (
                    emptyState("suspenso")
                  ) : (
                    <div className={projectGrid}>{list.map((p) => renderCard(p))}</div>
                  );
                })()}
              </TabsContent>
            </Tabs>
          );
        })()}

        {/* Hall da Fama: recolhido, no fim da tela. */}
        <div className="mt-10">
          <HallOfFame />
        </div>

        {/* Edit Dialog */}
        <Dialog
          open={!!editing}
          onOpenChange={(o) => {
            if (!o) {
              setEditing(null);
              setSelectedMembers([]);
            }
          }}
        >
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle>Editar projeto</DialogTitle>
            </DialogHeader>
            {editing && (
              <>
                <div className="space-y-4 py-2">
                  <div className="space-y-2">
                    <Label>Nome do projeto</Label>
                    <Input
                      value={editing.name}
                      onChange={(e) =>
                        setEditing({ ...editing, name: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Descrição</Label>
                    <Textarea
                      value={editing.description ?? ""}
                      onChange={(e) =>
                        setEditing({ ...editing, description: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2">
                      <Users className="h-4 w-4" /> Equipe
                    </Label>
                    <Input
                      placeholder="Buscar por email (mín. 2 caracteres)..."
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                    />
                    {memberSearch.trim().length >= 2 && (
                      <div className="border rounded-lg max-h-36 overflow-y-auto bg-muted/20">
                        {searching ? (
                          <p className="text-xs text-muted-foreground p-3">Buscando...</p>
                        ) : searchResults.filter((p) => !selectedMembers.some((m) => m.id === p.id)).length === 0 ? (
                          <p className="text-xs text-muted-foreground p-3">Nenhum usuário encontrado.</p>
                        ) : (
                          searchResults
                            .filter((p) => !selectedMembers.some((m) => m.id === p.id))
                            .map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => addMember(p)}
                                className="w-full text-left text-sm p-2 hover:bg-secondary transition-colors truncate"
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <UserAvatar profile={p} className="h-6 w-6 text-[10px]" />
                                  <span className="truncate">{profileLabel(p)}</span>
                                  {p.display_name && <span className="truncate text-xs text-muted-foreground">{p.email}</span>}
                                </span>
                              </button>
                            ))
                        )}
                      </div>
                    )}
                    {selectedMembers.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {selectedMembers.map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 text-primary px-2.5 py-1 text-xs"
                          >
                            {profileLabel(profileById(m.id) ?? m, m.id)}
                            <button
                              type="button"
                              onClick={() => removeMember(m.id)}
                              className="hover:text-destructive"
                              aria-label="Remover membro"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <Button variant="ghost" onClick={() => setEditing(null)}>
                    Cancelar
                  </Button>
                  <Button
                    onClick={() => updateProject.mutate(editing)}
                    disabled={!editing.name || updateProject.isPending}
                  >
                    {updateProject.isPending ? "Salvando..." : "Salvar alterações"}
                  </Button>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation */}
        <AlertDialog
          open={!!deleting}
          onOpenChange={(o) => !o && setDeleting(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="text-destructive">
                Excluir projeto permanentemente?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Esta ação <strong>não pode ser desfeita</strong>. Todas as sprints e
                tarefas vinculadas a <strong>“{deleting?.name}”</strong> serão
                removidas em cascata.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={(e) => {
                  e.preventDefault();
                  if (deleting) deleteProject.mutate(deleting.id);
                }}
                disabled={deleteProject.isPending}
              >
                {deleteProject.isPending ? "Excluindo..." : "Sim, excluir tudo"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
    </AppLayout>
  );
}
