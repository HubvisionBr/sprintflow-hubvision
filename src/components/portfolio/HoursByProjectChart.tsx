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
import { formatWorkTimeValue, workTimeValue, type WorkTimeUnit } from "@/lib/work-time";

/** Tempo apontado por projeto, em minutos. */
export type ProjectMinutes = { project_id: string; name: string; minutes: number };

export function HoursByProjectChart({ data, unit }: { data: ProjectMinutes[]; unit: WorkTimeUnit }) {
  const chartData = data
    .filter((d) => d.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
    .map((d) => ({
      name: d.name.length > 24 ? d.name.slice(0, 24) + "…" : d.name,
      full: d.name,
      worked: workTimeValue(d.minutes, unit),
    }));

  if (chartData.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">
        Nenhum tempo apontado no período filtrado.
      </Card>
    );
  }

  const height = Math.max(160, chartData.length * 36);

  return (
    <Card className="p-4 md:p-6">
      <div className="mb-4">
        <h3 className="font-semibold">Tempo gasto por projeto</h3>
        <p className="text-xs text-muted-foreground">
          Soma do tempo apontado ao concluir tarefas, no período filtrado, em {unit === "min" ? "minutos" : "horas"}.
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
              formatter={(value) => [formatWorkTimeValue(Number(value), unit), "Tempo gasto"]}
            />
            <Bar
              dataKey="worked"
              name="Tempo gasto"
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
