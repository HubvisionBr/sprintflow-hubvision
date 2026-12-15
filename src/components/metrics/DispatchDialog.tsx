import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { weekdayShort } from "@/lib/team-reports";
import { cn } from "@/lib/utils";

/** Janela de configuração de um disparo: título e botões fixos, só o meio rola. */
export function DispatchDialog({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-[520px]">
        <DialogHeader className="shrink-0 px-6 pb-4 pr-12 pt-6 text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-6 pt-1">{children}</div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border px-6 py-4">{footer}</div>
      </DialogContent>
    </Dialog>
  );
}

const allHours = Array.from({ length: 24 }, (_, h) => h);

/** Dias e horário do envio. */
export function ScheduleFields({
  id,
  hour,
  onHourChange,
  weekdays,
  onWeekdaysChange,
  hours = allHours,
}: {
  id: string;
  hour: number;
  onHourChange: (hour: number) => void;
  weekdays: string[];
  onWeekdaysChange: (days: string[]) => void;
  hours?: number[];
}) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-4">
      <div className="min-w-0 space-y-2">
        <Label>Dias</Label>
        <ToggleGroup
          type="multiple"
          value={weekdays}
          onValueChange={onWeekdaysChange}
          className="flex-wrap justify-start gap-1"
        >
          {weekdayShort.map((label, d) => (
            <ToggleGroupItem
              key={d}
              value={String(d)}
              size="sm"
              className="h-10 w-10 border border-border px-0 text-xs data-[state=on]:border-primary/40 data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
            >
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-hour`}>Horário</Label>
        <Select value={String(hour)} onValueChange={(v) => onHourChange(Number(v))}>
          <SelectTrigger id={`${id}-hour`} className="h-10 w-24">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {hours.map((h) => (
              <SelectItem key={h} value={String(h)}>
                {String(h).padStart(2, "0")}:00
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

/** Parte técnica, recolhida: a conexão com o n8n raramente muda. */
export function AdvancedFields({
  id,
  defaultOpen,
  url,
  onUrlChange,
  secret,
  onSecretChange,
  children,
}: {
  id: string;
  defaultOpen: boolean;
  url: string;
  onUrlChange: (url: string) => void;
  secret: string;
  onSecretChange: (secret: string) => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-t border-border pt-4">
      <CollapsibleTrigger className="flex w-full items-center justify-between rounded-md text-left text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Avançado
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-4 pt-4">
        {children}
        <div className="space-y-2">
          <Label htmlFor={`${id}-webhook`}>Webhook do n8n</Label>
          <Input
            id={`${id}-webhook`}
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            placeholder="https://n8n.empresa.com/webhook/..."
            className="font-mono text-xs"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-secret`}>Segredo do webhook</Label>
          <Input
            id={`${id}-secret`}
            type="password"
            autoComplete="off"
            value={secret}
            onChange={(e) => onSecretChange(e.target.value)}
            className="font-mono text-xs"
          />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
