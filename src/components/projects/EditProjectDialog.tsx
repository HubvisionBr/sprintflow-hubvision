import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useOwnerReportForm } from "@/hooks/useOwnerReportForm";
import { profileLabel, useProfileIndex, type Profile } from "@/hooks/useProfiles";
import { supabase } from "@/integrations/supabase/client";
import { isRetiredAccount } from "@/lib/accounts";
import { notifyError } from "@/lib/errors";
import { OwnerReportFields } from "./OwnerReportFields";

export type ProjectEdit = { name: string; description: string; memberIds: string[] };

type EditableProject = {
  id: string;
  name: string;
  description: string | null;
  user_id: string;
  project_members?: { user_id: string }[] | null;
};

const tabClass =
  "rounded-none border-b-2 border-transparent px-0 pb-3 pt-1 text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none";

/**
 * Editar projeto em abas: dados, equipe e, para Admin, o resumo para o dono. Um Salvar só
 * para tudo. Monte só quando abrir (o formulário começa do que está salvo).
 */
export function EditProjectDialog({
  project,
  isAdmin,
  onClose,
  onSave,
}: {
  project: EditableProject;
  isAdmin: boolean;
  onClose: () => void;
  /** Grava nome, descrição e equipe. */
  onSave: (edit: ProjectEdit) => Promise<unknown>;
}) {
  const { user } = useAuth();
  const profiles = useProfileIndex();
  const [tab, setTab] = useState("project");
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [memberIds, setMemberIds] = useState(() => (project.project_members ?? []).map((m) => m.user_id));
  // Quem acabou de entrar pela busca pode ainda não estar entre os perfis carregados.
  const [added, setAdded] = useState<Map<string, Profile>>(new Map());
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search, 350).trim();
  const owner = useOwnerReportForm(project.id, isAdmin);

  const { data: found = [], isFetching: searching } = useQuery({
    queryKey: ["search-profiles", term],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("search_profiles", { _search: term });
      if (error) throw error;
      return ((data ?? []) as Profile[]).filter((p) => !isRetiredAccount(p.email));
    },
    enabled: term.length >= 2,
  });

  const profileOf = (id: string) => profiles.get(id) ?? added.get(id);
  // Contas antigas (old_) continuam no projeto, mas não aparecem na lista.
  const team = memberIds
    .filter((id) => !isRetiredAccount(profileOf(id)?.email))
    .map((id) => ({ id, profile: profileOf(id), label: profileLabel(profileOf(id), "Sem nome") }))
    .sort(
      (a, b) =>
        Number(b.id === project.user_id) - Number(a.id === project.user_id) || a.label.localeCompare(b.label, "pt-BR"),
    );
  const results = found.filter((p) => !memberIds.includes(p.id));

  const add = (p: Profile) => {
    setAdded((old) => new Map(old).set(p.id, p));
    setMemberIds((ids) => [...ids, p.id]);
    setSearch("");
  };

  const save = useMutation({
    mutationFn: async () => {
      if (owner.dirty && owner.error) {
        setTab("owner");
        throw new Error(owner.error);
      }
      await onSave({ name, description, memberIds });
      if (owner.dirty) await owner.save();
    },
    onSuccess: () => {
      toast.success("Projeto salvo");
      onClose();
    },
    onError: (e) => notifyError(e, "Não foi possível salvar o projeto."),
  });

  return (
    <Dialog open onOpenChange={(v) => !v && !save.isPending && onClose()}>
      <DialogContent className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-[520px]">
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader className="shrink-0 space-y-0 border-b border-border px-6 pt-6 text-left">
            <DialogTitle className="truncate pb-1 pr-8">{project.name}</DialogTitle>
            <DialogDescription className="sr-only">Editar os dados, a equipe e o resumo do projeto.</DialogDescription>
            <TabsList className="h-auto max-w-full justify-start gap-5 overflow-x-auto overflow-y-hidden rounded-none bg-transparent p-0 pt-3">
              <TabsTrigger value="project" className={tabClass}>
                Projeto
              </TabsTrigger>
              <TabsTrigger value="team" className={tabClass}>
                Equipe <span className="ml-1.5 font-normal text-muted-foreground">{team.length}</span>
              </TabsTrigger>
              {isAdmin && (
                <TabsTrigger value="owner" className={tabClass}>
                  Resumo para o dono
                </TabsTrigger>
              )}
            </TabsList>
          </DialogHeader>

          {/* Altura estável: trocar de aba não faz a janela pular. */}
          <div className="h-[340px] min-h-0 overflow-y-auto px-6 py-5">
            <TabsContent value="project" className="mt-0 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="edit-project-name">Nome</Label>
                <Input id="edit-project-name" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-project-description">Descrição</Label>
                <Textarea
                  id="edit-project-description"
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Sobre o que é este projeto?"
                />
              </div>
            </TabsContent>

            <TabsContent value="team" className="mt-0 space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Adicionar pessoa por nome ou e-mail"
                  aria-label="Adicionar pessoa por nome ou e-mail"
                  className="pl-9"
                />
              </div>
              {search.trim().length >= 2 ? (
                <ul aria-label="Pessoas encontradas">
                  {searching || term !== search.trim() ? (
                    <li className="py-6 text-center text-sm text-muted-foreground">Buscando...</li>
                  ) : results.length === 0 ? (
                    <li className="py-6 text-center text-sm text-muted-foreground">
                      Ninguém para adicionar com esse nome.
                    </li>
                  ) : (
                    results.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => add(p)}
                          className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <UserAvatar profile={p} className="h-8 w-8 text-xs" />
                          <span className="min-w-0 flex-1 truncate text-sm">{profileLabel(p)}</span>
                          <span className="text-xs font-medium text-primary">Adicionar</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              ) : (
                <ul className="divide-y divide-border/70" aria-label="Equipe do projeto">
                  {team.map((m) => (
                    <li key={m.id} className="flex min-h-[52px] items-center gap-3 py-2">
                      <UserAvatar profile={m.profile} className="h-8 w-8 text-xs" />
                      <span className="min-w-0 flex-1 truncate text-sm">{m.label}</span>
                      {m.id === project.user_id ? (
                        <span className="text-xs text-muted-foreground">Criou o projeto</span>
                      ) : m.id === user?.id ? (
                        <span className="text-xs text-muted-foreground">Você</span>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => setMemberIds((ids) => ids.filter((id) => id !== m.id))}
                          aria-label={`Remover ${m.label}`}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            {isAdmin && (
              <TabsContent value="owner" className="mt-0">
                <OwnerReportFields projectId={project.id} form={owner} />
              </TabsContent>
            )}
          </div>
        </Tabs>

        <div className="flex shrink-0 justify-end gap-2 border-t border-border px-6 py-4">
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => save.mutate()} disabled={!name.trim() || save.isPending}>
            {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
