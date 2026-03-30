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
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Pencil, Trash2, Link2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ViewToggle } from "@/components/ViewToggle";
import { KanbanBoard, type KanbanItem } from "@/components/KanbanBoard";
import type { Database } from "@/integrations/supabase/types";

type Sprint = Database["public"]["Tables"]["sprints"]["Row"];
type SprintInsert = Database["public"]["Tables"]["sprints"]["Insert"];

const statusLabels: Record<string, string> = { planning: "Planejamento", active: "Ativo", completed: "Concluído" };
const statusColors: Record<string, string> = {
  planning: "bg-secondary text-secondary-foreground",
  active: "bg-primary/10 text-primary",
  completed: "bg-success/10 text-success",
};

const kanbanColumns = [
  { key: "planning", label: "Planejamento", colorClass: "bg-muted-foreground" },
  { key: "active", label: "Ativo", colorClass: "bg-primary" },
  { key: "completed", label: "Concluído", colorClass: "bg-success" },
];

function SprintForm({ sprint, onSave, onCancel }: { sprint?: Sprint; onSave: (data: Partial<SprintInsert>) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(sprint?.title ?? "");
  const [goal, setGoal] = useState(sprint?.goal ?? "");
  const [startDate, setStartDate] = useState(sprint?.start_date ?? "");
  const [endDate, setEndDate] = useState(sprint?.end_date ?? "");
  const [status, setStatus] = useState(sprint?.status ?? "planning");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ title, goal: goal || null, start_date: startDate, end_date: endDate, status });
      }}
      className="space-y-4"
    >
      <div className="space-y-2">
        <Label>Título</Label>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
      </div>
      <div className="space-y-2">
        <Label>Objetivo</Label>
        <Textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={2} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Início</Label>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label>Fim</Label>
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
        </div>
      </div>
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
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
        <Button type="submit">Salvar</Button>
      </div>
    </form>
  );
}

function LinkItemsDialog({ sprint }: { sprint: Sprint }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: roadmapItems = [] } = useQuery({
    queryKey: ["roadmap_items"],
    queryFn: async () => {
      const { data, error } = await supabase.from("roadmap_items").select("*").eq("user_id", user!.id);
      if (error) throw error;
      return data;
    },
  });

  const { data: linkedIds = [] } = useQuery({
    queryKey: ["sprint_items", sprint.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("sprint_items").select("roadmap_item_id").eq("sprint_id", sprint.id);
      if (error) throw error;
      return data.map((d) => d.roadmap_item_id);
    },
  });

  const toggleItem = useMutation({
    mutationFn: async (roadmapItemId: string) => {
      const isLinked = linkedIds.includes(roadmapItemId);
      if (isLinked) {
        const { error } = await supabase.from("sprint_items").delete().eq("sprint_id", sprint.id).eq("roadmap_item_id", roadmapItemId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("sprint_items").insert({ sprint_id: sprint.id, roadmap_item_id: roadmapItemId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprint_items", sprint.id] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon"><Link2 className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display">Vincular itens a "{sprint.title}"</DialogTitle>
        </DialogHeader>
        {roadmapItems.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Nenhum item no roadmap.</p>
        ) : (
          <div className="max-h-80 space-y-2 overflow-auto">
            {roadmapItems.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-secondary"
              >
                <Checkbox
                  checked={linkedIds.includes(item.id)}
                  onCheckedChange={() => toggleItem.mutate(item.id)}
                />
                <div>
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.status} · {item.priority}</p>
                </div>
              </label>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function Sprints() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Sprint | null>(null);
  const [view, setView] = useState<"list" | "kanban">("kanban");

  const { data: sprints = [], isLoading } = useQuery({
    queryKey: ["sprints"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sprints").select("*").order("start_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: Partial<SprintInsert>) => {
      const { error } = await supabase.from("sprints").insert({ ...data, user_id: user!.id } as SprintInsert);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints"] });
      setDialogOpen(false);
      toast.success("Sprint criado!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...data }: Partial<Sprint> & { id: string }) => {
      const { error } = await supabase.from("sprints").update(data).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints"] });
      setEditing(null);
      toast.success("Sprint atualizado!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("sprints").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sprints"] });
      toast.success("Sprint removido!");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleKanbanStatusChange = (sprintId: string, newStatus: string) => {
    updateMutation.mutate({ id: sprintId, status: newStatus });
  };

  const kanbanItems: KanbanItem[] = sprints.map((sprint) => ({
    id: sprint.id,
    title: sprint.title,
    subtitle: sprint.goal
      ? `${sprint.goal} · ${format(new Date(sprint.start_date), "dd/MM")} — ${format(new Date(sprint.end_date), "dd/MM")}`
      : `${format(new Date(sprint.start_date), "dd/MM")} — ${format(new Date(sprint.end_date), "dd/MM")}`,
    userId: sprint.user_id,
    actions: sprint.user_id === user?.id ? (
      <>
        <LinkItemsDialog sprint={sprint} />
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setEditing(sprint)}>
          <Pencil className="h-3 w-3" />
        </Button>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => deleteMutation.mutate(sprint.id)}>
          <Trash2 className="h-3 w-3 text-destructive" />
        </Button>
      </>
    ) : undefined,
  }));

  const getSprintStatus = (item: KanbanItem) => {
    const original = sprints.find((s) => s.id === item.id);
    return original?.status ?? "planning";
  };

  return (
    <AppLayout>
      <div className="animate-fade-in space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold">Sprints</h2>
            <p className="text-muted-foreground">Organize seus sprints e vincule itens do roadmap</p>
          </div>
          <div className="flex items-center gap-2">
            <ViewToggle view={view} onChange={setView} />
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button><Plus className="mr-2 h-4 w-4" />Novo Sprint</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle className="font-display">Novo Sprint</DialogTitle></DialogHeader>
                <SprintForm onSave={(data) => createMutation.mutate(data)} onCancel={() => setDialogOpen(false)} />
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : view === "kanban" ? (
          sprints.length === 0 ? (
            <Card><CardContent className="py-12 text-center"><p className="text-muted-foreground">Nenhum sprint ainda. Crie o primeiro!</p></CardContent></Card>
          ) : (
            <KanbanBoard
              columns={kanbanColumns}
              items={kanbanItems}
              getItemStatus={getSprintStatus}
              onStatusChange={handleKanbanStatusChange}
              currentUserId={user?.id}
            />
          )
        ) : (
          sprints.length === 0 ? (
            <Card><CardContent className="py-12 text-center"><p className="text-muted-foreground">Nenhum sprint ainda. Crie o primeiro!</p></CardContent></Card>
          ) : (
            <div className="space-y-3">
              {sprints.map((sprint) => (
                <Card key={sprint.id}>
                  <CardContent className="flex items-center justify-between p-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium">{sprint.title}</h3>
                        <Badge variant="outline" className={statusColors[sprint.status]}>
                          {statusLabels[sprint.status]}
                        </Badge>
                      </div>
                      {sprint.goal && <p className="mt-1 text-sm text-muted-foreground">{sprint.goal}</p>}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {format(new Date(sprint.start_date), "dd/MM/yyyy")} — {format(new Date(sprint.end_date), "dd/MM/yyyy")}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <LinkItemsDialog sprint={sprint} />
                      <Button variant="ghost" size="icon" onClick={() => setEditing(sprint)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => deleteMutation.mutate(sprint.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        )}

        <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle className="font-display">Editar Sprint</DialogTitle></DialogHeader>
            {editing && (
              <SprintForm
                sprint={editing}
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
