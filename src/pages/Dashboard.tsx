import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Map, Zap, CheckCircle2, Clock } from "lucide-react";
import { Link } from "react-router-dom";

export default function Dashboard() {
  const { user } = useAuth();

  const { data: roadmapItems = [] } = useQuery({
    queryKey: ["roadmap_items"],
    queryFn: async () => {
      const { data, error } = await supabase.from("roadmap_items").select("*").eq("user_id", user!.id);
      if (error) throw error;
      return data;
    },
  });

  const { data: sprints = [] } = useQuery({
    queryKey: ["sprints"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sprints").select("*").eq("user_id", user!.id);
      if (error) throw error;
      return data;
    },
  });

  const stats = [
    { label: "Itens no Roadmap", value: roadmapItems.length, icon: Map, color: "text-primary" },
    { label: "Sprints", value: sprints.length, icon: Zap, color: "text-accent" },
    { label: "Concluídos", value: roadmapItems.filter((i) => i.status === "done").length, icon: CheckCircle2, color: "text-success" },
    { label: "Em progresso", value: roadmapItems.filter((i) => i.status === "in_progress").length, icon: Clock, color: "text-warning" },
  ];

  return (
    <AppLayout>
      <div className="animate-fade-in space-y-8">
        <div>
          <h2 className="font-display text-2xl font-bold text-foreground">Dashboard</h2>
          <p className="text-muted-foreground">Visão geral do seu projeto</p>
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
              {roadmapItems.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum item ainda.{" "}
                  <Link to="/roadmap" className="text-primary hover:underline">Criar primeiro item</Link>
                </p>
              ) : (
                <ul className="space-y-2">
                  {roadmapItems.slice(0, 5).map((item) => (
                    <li key={item.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                      <span className="text-sm font-medium">{item.title}</span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                        {item.status}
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
              {sprints.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum sprint ainda.{" "}
                  <Link to="/sprints" className="text-primary hover:underline">Criar primeiro sprint</Link>
                </p>
              ) : (
                <ul className="space-y-2">
                  {sprints.slice(0, 5).map((sprint) => (
                    <li key={sprint.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                      <span className="text-sm font-medium">{sprint.title}</span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                        {sprint.status}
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
