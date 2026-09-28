import { useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Clock, ListChecks, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";
import { notifyError } from "@/lib/errors";
import { useProfileMap } from "@/hooks/useProfiles";

type Entry = {
  id: string;
  title: string;
  description: string | null;
  actual_hours: number | null;
  created_at: string;
  user_id: string;
};

function todayInputValue() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return "Hoje";
  if (isYesterday(d)) return "Ontem";
  return format(d, "EEEE, dd 'de' MMMM", { locale: ptBR });
}

export default function ActivityLog() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");
  const profileMap = useProfileMap();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hours, setHours] = useState("");
  const [date, setDate] = useState(todayInputValue());

  const { data: project } = useQuery({
    queryKey: ["log-project", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("id, name")
        .eq("id", projectId!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!projectId,
  });

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["log-entries", projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roadmap_items")
        .select("id, title, description, actual_hours, created_at, user_id")
        .eq("project_id", projectId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Entry[];
    },
    enabled: !!projectId,
  });

  const groups = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of entries) {
      const key = new Date(e.created_at).toDateString();
      const list = map.get(key) ?? [];
      list.push(e);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [entries]);

  const totalHours = useMemo(
    () => Math.round(entries.reduce((sum, e) => sum + (e.actual_hours ? Number(e.actual_hours) : 0), 0) * 10) / 10,
    [entries]
  );

  const createEntry = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
      const parsedHours = parseFloat(hours.replace(",", "."));
      if (!title.trim()) throw new Error("Descreva o que você fez.");
      if (!Number.isFinite(parsedHours) || parsedHours <= 0) {
        throw new Error("Informe quantas horas foram gastas (número maior que 0).");
      }
      const createdAt = date ? new Date(`${date}T12:00:00`).toISOString() : undefined;
      const { error } = await supabase.from("roadmap_items").insert({
        project_id: projectId!,
        sprint_id: null,
        title: title.trim(),
        description: description.trim() || null,
        status: "done",
        actual_hours: parsedHours,
        user_id: user.id,
        assignee_id: user.id,
        ...(createdAt ? { created_at: createdAt } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] });
      setTitle("");
      setDescription("");
      setHours("");
      setDate(todayInputValue());
      toast.success("Registrado!");
    },
    onError: (err) => notifyError(err),
  });

  const deleteEntry = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("roadmap_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["log-entries", projectId] });
      toast.success("Registro removido.");
    },
    onError: (err) => notifyError(err),
  });

  if (!projectId) {
    return (
      <AppLayout>
        <div className="p-8">Projeto inválido. Volte ao Dashboard.</div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")} aria-label="Voltar">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ListChecks className="h-3.5 w-3.5" /> Diário de atividades
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              {project ? project.name : <Skeleton className="h-7 w-40" />}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" /> {totalHours}h no total
          </span>
          <span>{entries.length} {entries.length === 1 ? "registro" : "registros"}</span>
        </div>

        <Card className="p-4 md:p-5 space-y-3">
          <div className="space-y-2">
            <Label htmlFor="log-title">O que você fez?</Label>
            <Input
              id="log-title"
              placeholder="Ex: Edição de cortes do podcast - ep 3"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="log-desc">Detalhes (opcional)</Label>
            <Textarea
              id="log-desc"
              placeholder="Contexto, links, observações..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="log-hours">Horas gastas</Label>
              <Input
                id="log-hours"
                type="number"
                min="0.1"
                step="0.1"
                placeholder="Ex: 2.5"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="log-date">Data</Label>
              <Input id="log-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end">
            <Button onClick={() => createEntry.mutate()} disabled={createEntry.isPending}>
              {createEntry.isPending ? "Registrando..." : "Registrar"}
            </Button>
          </div>
        </Card>

        <div className="space-y-6">
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : groups.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-10">
              Nenhum registro ainda. Anote o que você fez acima.
            </p>
          ) : (
            groups.map(([key, dayEntries]) => (
              <div key={key} className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {dayLabel(dayEntries[0].created_at)}
                </h3>
                <div className="space-y-2">
                  {dayEntries.map((e) => (
                    <Card key={e.id} className="p-3.5 flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium break-words">{e.title}</p>
                        {e.description && (
                          <p className="text-xs text-muted-foreground mt-0.5 break-words">{e.description}</p>
                        )}
                        <p className="text-[11px] text-muted-foreground mt-1.5">
                          {profileMap.get(e.user_id) ?? "—"} ·{" "}
                          {format(new Date(e.created_at), "HH:mm", { locale: ptBR })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {e.actual_hours != null ? (
                          <span className="rounded-full bg-primary/10 text-primary px-2.5 py-1 text-xs font-medium tabular-nums whitespace-nowrap">
                            {e.actual_hours}h
                          </span>
                        ) : (
                          <span className="rounded-full bg-muted text-muted-foreground px-2.5 py-1 text-xs whitespace-nowrap">
                            sem horas
                          </span>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => deleteEntry.mutate(e.id)}
                          aria-label="Excluir registro"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </AppLayout>
  );
}
