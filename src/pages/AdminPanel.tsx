import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionNav } from "@/components/SectionNav";
import { settingsSections } from "@/lib/sections";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { setUserQa } from "@/lib/qa";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Pencil, Trash2, UserX, UserCheck } from "lucide-react";
import { NewUserDialog } from "@/components/admin/NewUserDialog";
import { WorkCapacityDialog } from "@/components/WorkCapacityDialog";
import { fetchCapacities, formatMinutesShort, type WorkCapacity } from "@/lib/work-capacity";
import { toast } from "sonner";
import { Navigate } from "react-router-dom";
import { notifyError } from "@/lib/errors";

interface AdminUser {
  id: string;
  email: string;
  created_at: string;
  is_active: boolean;
  roles: string[];
}

function callAdminFn(action: string, payload: Record<string, unknown> = {}) {
  return supabase.functions.invoke("admin-users", {
    body: { action, ...payload },
  });
}

export default function AdminPanel() {
  const { user } = useAuth();
  const { data: isAdmin, isLoading: adminLoading } = useIsAdmin();
  const queryClient = useQueryClient();

  const { data: users = [], isLoading } = useQuery<AdminUser[]>({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const { data, error } = await callAdminFn("list_users");
      if (error) throw error;
      return data as AdminUser[];
    },
    enabled: !!isAdmin,
  });

  // Jornada de cada pessoa (banco sem a migration: a coluna mostra "—").
  const { data: capacities, isError: capacityMissing } = useQuery({
    queryKey: ["work-capacities"],
    queryFn: fetchCapacities,
    enabled: !!isAdmin,
    meta: { silent: true },
    retry: false,
  });
  // Quem é QA (profiles.is_qa). Banco sem a migration: a coluna fica desligada.
  const { data: qaMap } = useQuery({
    queryKey: ["profiles-qa"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id,is_qa");
      if (error) throw error;
      return new Map((data ?? []).map((p) => [p.id, !!p.is_qa]));
    },
    enabled: !!isAdmin,
    meta: { silent: true },
    retry: false,
  });
  const setQaMutation = useMutation({
    mutationFn: ({ userId, isQa }: { userId: string; isQa: boolean }) => setUserQa(userId, isQa),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ["profiles-qa"] });
      queryClient.invalidateQueries({ queryKey: ["is-qa"] });
      toast.success(v.isQa ? "Agora essa pessoa é QA." : "Essa pessoa deixou de ser QA.");
    },
    onError: (e) => notifyError(e),
  });
  const [editingCapacity, setEditingCapacity] = useState<{ id: string; label: string; capacity?: WorkCapacity } | null>(null);

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await callAdminFn("delete_user", { userId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Usuário excluído. O que ele criou passou para a sua conta.");
    },
    onError: (e) => notifyError(e),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await callAdminFn("toggle_active", { userId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Status atualizado");
    },
    onError: (e) => notifyError(e),
  });

  const setRoleMutation = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: string }) => {
      const { error } = await callAdminFn("set_role", { userId, role });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Perfil atualizado");
    },
    onError: (e) => notifyError(e),
  });

  if (adminLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          Verificando permissões...
        </div>
      </AppLayout>
    );
  }

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="space-y-4">
          <PageHeader
            title="Configurações"
            description="Usuários: quem tem acesso ao workspace, com que perfil e em que situação."
            actions={<NewUserDialog />}
          />
          <SectionNav items={settingsSections(true)} label="Configurações" />
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Carregando usuários...</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Perfil</TableHead>
                  <TableHead title="Recebe as atividades em Testando para testar">QA</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Jornada</TableHead>
                  <TableHead>Criado em</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => {
                  const isSelf = u.id === user?.id;
                  const currentRole = u.roles.includes("admin") ? "admin" : "user";

                  return (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">{u.email}</TableCell>
                      <TableCell>
                        <Select
                          value={currentRole}
                          onValueChange={(val) =>
                            setRoleMutation.mutate({ userId: u.id, role: val })
                          }
                          disabled={isSelf}
                        >
                          <SelectTrigger className="w-[140px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="admin">Administrador</SelectItem>
                            <SelectItem value="user">Usuário</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={!!qaMap?.get(u.id)}
                          disabled={!qaMap || setQaMutation.isPending}
                          onCheckedChange={(v) => setQaMutation.mutate({ userId: u.id, isQa: v })}
                          aria-label={`QA: ${u.email}. Recebe as atividades em Testando para testar`}
                          title="Recebe as atividades em Testando para testar"
                        />
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.is_active ? "default" : "destructive"}>
                          {u.is_active ? "Ativo" : "Inativo"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {(() => {
                          const c = capacities?.get(u.id);
                          if (capacityMissing || !c) return <span className="text-muted-foreground">—</span>;
                          const short = formatMinutesShort(c);
                          return (
                            <button
                              type="button"
                              onClick={() => setEditingCapacity({ id: u.id, label: u.email, capacity: c })}
                              className="group flex items-center gap-2 whitespace-nowrap rounded-md text-left text-sm"
                              title="Mudar jornada"
                            >
                              <span>
                                <span className="font-medium tabular-nums">{short.weekly}</span>
                                <span className="text-muted-foreground"> por semana</span>
                                <span className="block text-xs text-muted-foreground">{short.detail}</span>
                              </span>
                              <Pencil className="h-3.5 w-3.5 text-muted-foreground opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
                            </button>
                          );
                        })()}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(u.created_at).toLocaleDateString("pt-BR")}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {!isSelf && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                title={u.is_active ? "Desativar" : "Ativar"}
                                aria-label={u.is_active ? "Desativar usuário" : "Ativar usuário"}
                                onClick={() => toggleActiveMutation.mutate(u.id)}
                              >
                                {u.is_active ? (
                                  <UserX className="h-4 w-4 text-warning" />
                                ) : (
                                  <UserCheck className="h-4 w-4 text-success" />
                                )}
                              </Button>

                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button variant="ghost" size="icon" title="Excluir" aria-label="Excluir usuário">
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Excluir usuário?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Esta ação é irreversível. O usuário{" "}
                                      <strong>{u.email}</strong> será excluído permanentemente. As tarefas, sprints e
                                      projetos que ele criou não somem: passam para a sua conta. Se a pessoa só saiu do
                                      time, prefira desativar.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={() => deleteMutation.mutate(u.id)}
                                    >
                                      Excluir
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </>
                          )}
                          {isSelf && (
                            <span className="text-xs text-muted-foreground italic">Você</span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
      <WorkCapacityDialog person={editingCapacity} onOpenChange={(v) => !v && setEditingCapacity(null)} />
    </AppLayout>
  );
}
