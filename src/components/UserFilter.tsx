import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProfiles } from "@/hooks/useProfiles";

interface UserFilterProps {
  value: string;
  onChange: (value: string) => void;
}

export function UserFilter({ value, onChange }: UserFilterProps) {
  const { data: profiles = [] } = useProfiles();

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-[220px]">
        <SelectValue placeholder="Usuário" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Todos os usuários</SelectItem>
        {profiles.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.email ?? "Desconhecido"}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
