import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, PenLine, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { notifyError } from "@/lib/errors";
import { invokeTeamReports, type WeeklyTexts } from "@/lib/team-reports";
import { PHRASE_MAX } from "../../../supabase/functions/team-reports/phrases";

/**
 * Textos do PDF semanal: uma frase simples por projeto (a IA escreve, o Admin revisa) e o
 * complemento do fim. Só o que for salvo aqui vai para o grupo, e só na semana em que foi escrito.
 */
export function WeeklyTextsEditor() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [phrases, setPhrases] = useState<Record<string, string>>({});
  const [highlights, setHighlights] = useState("");

  const { data, isFetching, isError } = useQuery({
    queryKey: ["weekly-texts"],
    queryFn: () => invokeTeamReports<WeeklyTexts>({ mode: "weekly_content" }),
    enabled: open,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!data) return;
    setPhrases(Object.fromEntries(data.projects.map((p) => [p.id, p.phrase])));
    setHighlights(data.highlights);
  }, [data]);

  const write = useMutation({
    mutationFn: () => invokeTeamReports<WeeklyTexts>({ mode: "weekly_phrases" }),
    onSuccess: (r) => {
      setPhrases((old) => ({ ...old, ...Object.fromEntries(r.projects.filter((p) => p.phrase).map((p) => [p.id, p.phrase])) }));
      toast.success("Frases prontas. Revise antes de salvar.");
    },
    onError: (e) => notifyError(e, "A IA não conseguiu escrever as frases."),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!data) return;
      const filled = Object.entries(phrases)
        .map(([id, text]) => [id, text.trim()])
        .filter(([, text]) => text);
      const { error } = await supabase
        .from("report_settings")
        .update({ weekly_content: { week: data.week, phrases: Object.fromEntries(filled), highlights: highlights.trim() } })
        .eq("report_type", "weekly");
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["weekly-texts"] });
      toast.success("Textos da semana salvos. Abra a Prévia para ver o PDF.");
      setOpen(false);
    },
    onError: (e) => notifyError(e),
  });

  const loading = isFetching && !write.isPending;
  const busy = loading || write.isPending || save.isPending;

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <PenLine className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="text-xs font-medium">Textos da semana</p>
          <p className="text-xs text-muted-foreground">Uma frase simples por projeto, revisada por você</p>
        </div>
      </div>
      <Button variant="outline" size="sm" className="h-8 shrink-0 text-xs" onClick={() => setOpen(true)}>
        Revisar
      </Button>

      <Dialog open={open} onOpenChange={(v) => !save.isPending && setOpen(v)}>
        <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col">
          <DialogHeader>
            <DialogTitle>Textos da semana{data ? ` · ${data.label}` : ""}</DialogTitle>
            <DialogDescription>
              Só vai para o grupo o que você salvar aqui. Sem frase, o projeto sai só com os números. Na semana
              seguinte os textos começam em branco.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex h-48 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Carregando os projetos da semana" />
            </div>
          ) : isError || !data ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Não foi possível carregar os projetos da semana.</p>
          ) : (
            <div className="-mx-1 space-y-4 overflow-y-auto px-1">
              {data.projects.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma entrega nesta semana ainda.</p>
              ) : (
                <>
                  <Button variant="outline" size="sm" onClick={() => write.mutate()} disabled={busy}>
                    {write.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
                    {write.isPending ? "Escrevendo..." : "Escrever com a IA"}
                  </Button>
                  {data.projects.map((p) => (
                    <div key={p.id} className="space-y-1.5">
                      <Label htmlFor={`phrase-${p.id}`} className="flex items-baseline justify-between gap-2 text-sm">
                        {p.name}
                        <span className="text-xs font-normal text-muted-foreground">
                          {p.deliveries} {p.deliveries === 1 ? "entrega" : "entregas"}
                        </span>
                      </Label>
                      <Textarea
                        id={`phrase-${p.id}`}
                        rows={2}
                        maxLength={PHRASE_MAX}
                        value={phrases[p.id] ?? ""}
                        onChange={(e) => setPhrases((old) => ({ ...old, [p.id]: e.target.value }))}
                        placeholder="O que melhorou na prática, sem termos técnicos."
                        className="min-h-0 text-sm"
                      />
                    </div>
                  ))}
                </>
              )}
              <div className="space-y-1.5 border-t border-border/70 pt-4">
                <Label htmlFor="weekly-highlights">Texto complementar (opcional)</Label>
                <Textarea
                  id="weekly-highlights"
                  rows={4}
                  value={highlights}
                  onChange={(e) => setHighlights(e.target.value)}
                  placeholder={"Principais novidades\nProjeto X: o que foi entregue."}
                  className="text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  Sai no fim do PDF. A 1ª linha, sem dois-pontos, vira o título; cada linha &quot;Título: descrição&quot; vira um item.
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={save.isPending}>
              Cancelar
            </Button>
            <Button onClick={() => save.mutate()} disabled={busy || !data}>
              {save.isPending ? "Salvando..." : "Salvar textos"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
