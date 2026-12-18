import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowRight, Compass, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { NewsItem } from "@/lib/whats-new";
import { cn } from "@/lib/utils";

/** Lista de novidades: cada uma com um botão que leva até a tela dela. As novas vêm marcadas. */
export function WhatsNewDialog({
  open,
  onOpenChange,
  items,
  fresh,
  onStartTour,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  items: NewsItem[];
  /** Ids que eram novos quando a janela abriu. */
  fresh: Set<string>;
  onStartTour: () => void;
}) {
  const navigate = useNavigate();
  const go = (to: string) => {
    onOpenChange(false);
    navigate(to);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-5 p-0 sm:rounded-xl">
        <DialogHeader className="space-y-1.5 px-6 pt-6 text-left">
          <DialogTitle className="flex items-center gap-2 font-display text-xl">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Sparkles className="h-4 w-4" aria-hidden />
            </span>
            Novidades no SprintFlow
          </DialogTitle>
          <DialogDescription>O que mudou na plataforma. Clique para ver cada novidade na tela dela.</DialogDescription>
        </DialogHeader>

        <ul className="space-y-3 px-6">
          {items.length === 0 && <li className="text-sm text-muted-foreground">Nenhuma novidade por enquanto.</li>}
          {items.map((n, i) => {
            const isNew = fresh.has(n.id);
            return (
              <li key={n.id} className="motion-safe:animate-fade-up" style={{ animationDelay: `${Math.min(i, 6) * 50}ms` }}>
                <Card className={cn("flex flex-col gap-3 p-4 sm:flex-row sm:items-center", isNew && "border-primary/40")}>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{format(parseISO(n.date), "d 'de' MMMM", { locale: ptBR })}</span>
                      {isNew && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">Novo</span>
                      )}
                    </p>
                    <h3 className="font-semibold leading-snug">{n.title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{n.body}</p>
                  </div>
                  <Button variant="outline" size="sm" className="shrink-0 self-start sm:self-center" onClick={() => go(n.to)}>
                    {n.cta} <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden />
                  </Button>
                </Card>
              </li>
            );
          })}
        </ul>

        <DialogFooter className="flex-col-reverse gap-2 border-t px-6 py-4 sm:flex-row sm:justify-between sm:space-x-0">
          <Button
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
              onStartTour();
            }}
          >
            <Compass className="mr-1.5 h-4 w-4" aria-hidden /> Fazer o tutorial
          </Button>
          <Button onClick={() => onOpenChange(false)}>Entendi</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
