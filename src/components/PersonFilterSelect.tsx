import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PersonFilter } from "@/lib/person-filter";

/** Seletor "Pessoa" da barra de filtros dos quadros. */
export function PersonFilterSelect({
  value,
  onChange,
  members,
  className,
  hideNone,
}: {
  value: PersonFilter;
  onChange: (value: PersonFilter) => void;
  members: { id: string; label: string }[];
  className?: string;
  /** Esconde "Sem responsável" (telas em que toda atividade tem uma pessoa). */
  hideNone?: boolean;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as PersonFilter)}>
      <SelectTrigger className={className ?? "h-9 w-auto min-w-[10rem] gap-2 text-sm"} aria-label="Filtrar por pessoa">
        <span className="text-muted-foreground">Pessoa:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Todas as pessoas</SelectItem>
        <SelectItem value="me">Eu</SelectItem>
        {!hideNone && <SelectItem value="none">Sem responsável</SelectItem>}
        {members.map((m) => (
          <SelectItem key={m.id} value={m.id}>
            {m.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
