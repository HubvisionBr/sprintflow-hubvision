import { parseLocalDate } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { movingAverage, type SprintMetrics } from "@/lib/roadmap-metrics";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

type Props = { metrics: SprintMetrics[] };

export function VelocityChart({ metrics }: Props) {
  if (metrics.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">
        Nenhum dado para exibir velocidade.
      </Card>
    );
  }

  const done = metrics.map((m) => m.done);
  const avg = movingAverage(done, 3);
  const data = metrics.map((m, i) => ({
    name:
      m.sprint.title.length > 14 ? m.sprint.title.slice(0, 14) + "…" : m.sprint.title,
    full: m.sprint.title,
    done: m.done,
    total: m.total,
    avg: avg[i] != null ? Number(avg[i]!.toFixed(1)) : null,
    range:
      m.sprint.start_date && m.sprint.end_date
        ? `${format(parseLocalDate(m.sprint.start_date)!, "dd/MM", { locale: ptBR })} → ${format(parseLocalDate(m.sprint.end_date)!, "dd/MM", { locale: ptBR })}`
        : "",
  }));

  return (
    <Card className="p-4 md:p-6">
      <div className="mb-4">
        <h3 className="font-semibold">Velocidade do time</h3>
        <p className="text-xs text-muted-foreground">
          Tarefas concluídas por sprint · linha = média móvel (3 sprints)
        </p>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} className="fill-muted-foreground" />
            <YAxis tick={{ fontSize: 11 }} className="fill-muted-foreground" allowDecimals={false} />
            <Tooltip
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
              formatter={(value, name, payload) => {
                if (name === "Concluídas") {
                  const total = payload?.payload?.total ?? 0;
                  return [`${value} de ${total}`, name];
                }
                return [value, name];
              }}
            />
            <Bar
              dataKey="done"
              name="Concluídas"
              fill="hsl(var(--primary))"
              radius={[4, 4, 0, 0]}
              maxBarSize={40}
            />
            <Line
              type="monotone"
              dataKey="avg"
              name="Média móvel"
              stroke="hsl(var(--warning))"
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
