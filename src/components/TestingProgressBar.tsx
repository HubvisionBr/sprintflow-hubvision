import { cn } from "@/lib/utils";

/**
 * Barra de avanço com duas tonalidades: sólido para o que está concluído e, logo depois,
 * um trecho claro para o que está em teste (cada tarefa em teste vale meia concluída).
 */
export function TestingProgressBar({
  done,
  testing,
  total,
  className,
  trackClassName = "bg-secondary",
}: {
  done: number;
  testing: number;
  total: number;
  className?: string;
  trackClassName?: string;
}) {
  const solid = total ? (done / total) * 100 : 0;
  const light = total ? ((0.5 * testing) / total) * 100 : 0;
  return (
    <div className={cn("flex h-2 w-full overflow-hidden rounded-full", trackClassName, className)}>
      <div className="h-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${solid}%` }} />
      <div className="h-full bg-primary/40 transition-[width] duration-500 ease-out" style={{ width: `${light}%` }} />
    </div>
  );
}
