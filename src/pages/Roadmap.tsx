import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { StatusFilter } from "@/components/StatusFilter";
import { UserFilter } from "@/components/UserFilter";
import { ViewToggle } from "@/components/ViewToggle";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import { useProfileMap } from "@/hooks/useProfiles";
import type { Database } from "@/integrations/supabase/types";

type RoadmapItem = Database["public"]["Tables"]["roadmap_items"]["Row"];
type RoadmapInsert = Database["public"]["Tables"]["roadmap_items"]["Insert"];

const statusLabels: Record<string, string> = { backlog: "Backlog", planned: "Planejado", in_progress: "Em progresso", done: "Concluído" };
const priorityLabels: Record<string, string> = { low: "Baixa", medium: "Média", high: "Alta", critical: "Crítica" };

const priorityColors: Record<string, string> = {
  low: "bg-secondary text-secondary-foreground",
  medium: "bg-primary/10 text-primary",
  high: "bg-warning/10 text-warning",
  critical: "bg-destructive/10 text-destructive",
};

const kanbanColumns = [
  { key: "backlog", label: "Backlog", colorClass: "bg-muted-foreground" },
  { key: "planned", label: "Planejado", colorClass: "bg-primary" },
  { key: "in_progress", label: "Em progresso", colorClass: "bg-warning" },
  { key: "done", label: "Concluído", colorClass: "bg-success" },
];

function ItemForm({ item, onSave, onCancel }: { item?: RoadmapItem; onSave: (data: Partial<RoadmapInsert>) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [status, setStatus] = useState(item?.status ?? "backlog");
  const [priority, setPriority] = useState(item?.priority ?? "medium");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ title, description: description || null, status, priority });
      }}
      className="space-y-4"
    >
      <div className="space-y-2">
        <Label>Título</Label>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
      </div>
      <div className="space-y-2">
        <Label>Descrição</Label>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Status</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as any)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(statusLabels).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Prioridade</Label>
          <Select value={priority} onValueChange={(v) => setPriority(v as any)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(priorityLabels).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
        <Button type="submit">Salvar</Button>
      </div>
    </form>
  );
}

export default function Roadmap() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const profileMap = useProfileMap();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<RoadmapItem | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [view, setView] = useState<"list" | "kanban">("kanban");

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["roadmap_items"],
    queryFn: async () => {
      const { data, error } = await supabase.from("roadmap_items").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const filtered = items.filter((i) => {
    if (statusFilter !== "all" && i.status !== statusFilter) return false;
    if (userFilter !== "all" && i.user_id !== userFilter) return false;
    return true;
  });

  const createMutation = useMutation({
    mutationFn: async (data: Partial<RoadmapInsert>) => {
      const { error } = await supabase.from("roadmap_items").insert({ ...data, user_id: user!.id } as RoadmapInsert);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items"] });
      setDialogOpen(false);
      toast.success("Item criado!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...data }: Partial<RoadmapItem> & { id: string }) => {
      const { error } = await supabase.from("roadmap_items").update(data).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items"] });
      setEditing(null);
      toast.success("Item atualizado!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("roadmap_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["roadmap_items"] });
      toast.success("Item removido!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleKanbanStatusChange = (itemId: string, newStatus: string) => {
    updateMutation.mutate({ id: itemId, status: newStatus });
  };

  const kanbanItems: KanbanItem[] = filtered.map((item) => ({
    id: item.id,
    title: item.title,
    subtitle: profileMap.get(item.user_id) ?? "—",
    badge: { label: priorityLabels[item.priority], className: priorityColors[item.priority] },
    userId: item.user_id,
    actions: item.user_id === user?.id ? (
      <>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setEditing(item)}>
          <Pencil className="h-3 w-3" />
        </Button>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => deleteMutation.mutate(item.id)}>
          <Trash2 className="h-3 w-3 text-destructive" />
        </Button>
      </>
    ) : undefined,
  }));

  const getItemStatus = (item: KanbanItem) => {
    const original = filtered.find((i) => i.id === item.id);
    return original?.status ?? "backlog";
  };

  return (
    <AppLayout>
      <div className="animate-fade-in space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold">Roadmap</h2>
            <p className="text-muted-foreground">Todos os itens do roadmap</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ViewToggle view={view} onChange={setView} />
            <StatusFilter value={statusFilter} onChange={setStatusFilter} options={statusLabels} />
            <UserFilter value={userFilter} onChange={setUserFilter} />
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button><Plus className="mr-2 h-4 w-4" />Novo Item</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle className="font-display">Novo Item</DialogTitle></DialogHeader>
                <ItemForm onSave={(data) => createMutation.mutate(data)} onCancel={() => setDialogOpen(false)} />
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : view === "kanban" ? (
          filtered.length === 0 ? (
            <Card><CardContent className="py-12 text-center"><p className="text-muted-foreground">Nenhum item encontrado.</p></CardContent></Card>
          ) : (
            <KanbanBoard
              columns={kanbanColumns}
              items={kanbanItems}
              getItemStatus={getItemStatus}
              onStatusChange={handleKanbanStatusChange}
              currentUserId={user?.id}
            />
          )
        ) : (
          filtered.length === 0 ? (
            <Card><CardContent className="py-12 text-center"><p className="text-muted-foreground">Nenhum item encontrado com os filtros selecionados.</p></CardContent></Card>
          ) : (
            <div className="space-y-3">
              {filtered.map((item) => (
                <Card key={item.id}>
                  <CardContent className="flex items-center justify-between p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium">{item.title}</h3>
                        <Badge variant="outline" className={priorityColors[item.priority]}>
                          {priorityLabels[item.priority]}
                        </Badge>
                      </div>
                      {item.description && <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>}
                      <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <span>{statusLabels[item.status]}</span>
                        <span>·</span>
                        <span>{profileMap.get(item.user_id) ?? "—"}</span>
                      </div>
                    </div>
                    {item.user_id === user?.id && (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" onClick={() => setEditing(item)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => deleteMutation.mutate(item.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        )}

        <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle className="font-display">Editar Item</DialogTitle></DialogHeader>
            {editing && (
              <ItemForm
                item={editing}
                onSave={(data) => updateMutation.mutate({ id: editing.id, ...data })}
                onCancel={() => setEditing(null)}
              />
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
