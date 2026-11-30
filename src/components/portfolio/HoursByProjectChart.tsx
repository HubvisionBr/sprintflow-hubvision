import { Card } from "@/components/ui/card";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ProjectHours = { project_id: string; name: string; hours: number };

export function HoursByProjectChart({ data }: { data: ProjectHours[] }) {
  const chartData = data
    .filter((d) => d.hours > 0)
    .sort((a, b) => b.hours - a.hours)
    .map((d) => ({
      name: d.name.length > 24 ? d.name.slice(0, 24) + "…" : d.name,
      full: d.name,
      hours: Math.round(d.hours * 10) / 10,
    }));

  if (chartData.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">
        Nenhuma hora registrada no período filtrado.
      </Card>
    );
  }

  const height = Math.max(160, chartData.length * 36);

  return (
    <Card className="p-4 md:p-6">
      <div className="mb-4">
        <h3 className="font-semibold">Horas gastas por projeto</h3>
        <p className="text-xs text-muted-foreground">
          Soma das horas apontadas ao concluir tarefas, no período filtrado.
        </p>
      </div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} className="stroke-border" />
            <XAxis
              type="number"
              tick={{ fontSize: 11 }}
              className="fill-muted-foreground"
              allowDecimals={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ fontSize: 11 }}
              className="fill-muted-foreground"
              width={140}
            />
            <Tooltip
              cursor={{ fill: "hsl(var(--muted))" }}
              contentStyle={{
                background: "hsl(var(--popover))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "8px",
                fontSize: "12px",
              }}
              labelFormatter={(_, payload) => {
                const p = payload?.[0]?.payload as { full?: string } | undefined;
                return p?.full ?? "";
              }}
              formatter={(value) => [`${value}h`, "Horas gastas"]}
            />
            <Bar
              dataKey="hours"
              name="Horas gastas"
              fill="hsl(var(--primary))"
              radius={[0, 4, 4, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
