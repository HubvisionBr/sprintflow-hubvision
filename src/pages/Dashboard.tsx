import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Map, Zap, CheckCircle2, Clock } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusFilter } from "@/components/StatusFilter";
import { UserFilter } from "@/components/UserFilter";
import { useProfileMap } from "@/hooks/useProfiles";

const roadmapStatusLabels: Record<string, string> = { backlog: "Backlog", planned: "Planejado", in_progress: "Em progresso", done: "Concluído" };
const sprintStatusLabels: Record<string, string> = { planning: "Planejamento", active: "Ativo", completed: "Concluído" };

export default function Dashboard() {
  const profileMap = useProfileMap();
  const [statusFilter, setStatusFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");

  const { data: roadmapItems = [] } = useQuery({
    queryKey: ["roadmap_items"],
    queryFn: async () => {
      const { data, error } = await supabase.from("roadmap_items").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ["sprints"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sprints").select("*").order("start_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const filteredRoadmap = roadmapItems.filter((i) => {
    if (statusFilter !== "all" && i.status !== statusFilter) return false;
    if (userFilter !== "all" && i.user_id !== userFilter) return false;
    return true;
  });

  const filteredSprints = sprints.filter((s) => {
    if (userFilter !== "all" && s.user_id !== userFilter) return false;
    return true;
  });

  const stats = [
    { label: "Itens no Roadmap", value: filteredRoadmap.length, icon: Map, color: "text-primary" },
    { label: "Sprints", value: filteredSprints.length, icon: Zap, color: "text-accent" },
    { label: "Concluídos", value: filteredRoadmap.filter((i) => i.status === "done").length, icon: CheckCircle2, color: "text-success" },
    { label: "Em progresso", value: filteredRoadmap.filter((i) => i.status === "in_progress").length, icon: Clock, color: "text-warning" },
  ];

  return (
    <AppLayout>
      <div className="animate-fade-in space-y-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold text-foreground">Dashboard</h2>
            <p className="text-muted-foreground">Visão geral de todos os projetos</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusFilter value={statusFilter} onChange={setStatusFilter} options={roadmapStatusLabels} label="Status do Roadmap" />
            <UserFilter value={userFilter} onChange={setUserFilter} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <Card key={stat.label}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">{stat.label}</CardTitle>
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
              </CardHeader>
              <CardContent>
                <p className="font-display text-3xl font-bold">{stat.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-lg">Roadmap Recente</CardTitle>
            </CardHeader>
            <CardContent>
              {filteredRoadmap.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum item encontrado.{" "}
                  <Link to="/roadmap" className="text-primary hover:underline">Ir para o Roadmap</Link>
                </p>
              ) : (
                <ul className="space-y-2">
                  {filteredRoadmap.slice(0, 5).map((item) => (
                    <li key={item.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                      <div className="min-w-0 flex-1">
                        <span className="text-sm font-medium">{item.title}</span>
                        <p className="truncate text-xs text-muted-foreground">{profileMap.get(item.user_id) ?? "—"}</p>
                      </div>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                        {roadmapStatusLabels[item.status] ?? item.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-lg">Sprints</CardTitle>
            </CardHeader>
            <CardContent>
              {filteredSprints.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum sprint encontrado.{" "}
                  <Link to="/sprints" className="text-primary hover:underline">Ir para Sprints</Link>
                </p>
              ) : (
                <ul className="space-y-2">
                  {filteredSprints.slice(0, 5).map((sprint) => (
                    <li key={sprint.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                      <div className="min-w-0 flex-1">
                        <span className="text-sm font-medium">{sprint.title}</span>
                        <p className="truncate text-xs text-muted-foreground">{profileMap.get(sprint.user_id) ?? "—"}</p>
                      </div>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                        {sprintStatusLabels[sprint.status] ?? sprint.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
