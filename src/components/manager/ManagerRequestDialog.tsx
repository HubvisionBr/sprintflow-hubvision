import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ChevronRight, FileUp, Loader2, Pencil, Plus, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { RequestRowCard } from "@/components/manager/RequestRowCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { getErrorMessage } from "@/lib/errors";
import {
  EMPTY_DRAFT,
  MAX_REQUEST_ROWS,
  MAX_REQUEST_TEXT,
  REQUEST_ACCEPT,
  askRequest,
  buildRows,
  createRequests,
  fetchRequestContext,
  loadRequestDraft,
  readRequestFile,
  rowDoubts,
  saveRequestDraft,
  setRowProject,
  type RequestDraft,
  type RequestRow,
  type RequestWhen,
} from "@/lib/manager-request";
import { cn } from "@/lib/utils";

const count = (n: number) => `${n} ${n === 1 ? "atividade" : "atividades"}`;

/** O gestor traz o pedido, a IA separa em atividades, ele revisa tudo e só então elas são criadas. */
export function ManagerRequestDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<RequestDraft>(EMPTY_DRAFT);
  // O mais novo, mesmo antes de a tela redesenhar: dois cliques seguidos não se desfazem.
  const latest = useRef(draft);
  const [editingText, setEditingText] = useState(true);
  const [progress, setProgress] = useState<[done: number, total: number]>([0, 1]);
  const [problem, setProblem] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const reviewRef = useRef<HTMLHeadingElement>(null);

  // O rascunho volta como estava, mesmo depois de fechar o navegador.
  useEffect(() => {
    if (!open || !userId) return;
    const saved = loadRequestDraft(userId);
    latest.current = saved;
    setDraft(saved);
    setEditingText(!saved.rows.length);
    setProblem(null);
  }, [open, userId]);

  const change = (patch: Partial<RequestDraft>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
    saveRequestDraft(userId, next);
  };

  const context = useQuery({
    queryKey: ["manager-request-context"],
    queryFn: fetchRequestContext,
    enabled: open,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    meta: { silent: true },
  });
  const ctx = context.data;
  const when: RequestWhen = ctx && !ctx.sprint ? "next" : draft.when;

  const readFile = useMutation({
    mutationFn: readRequestFile,
    onMutate: () => setProblem(null),
    onSuccess: (text) => {
      const joined = [latest.current.text.trim(), text].filter(Boolean).join("\n\n");
      if (joined.length > MAX_REQUEST_TEXT) setProblem("O arquivo é grande demais para um pedido só. Envie em partes.");
      else change({ text: joined });
    },
    onError: (e) => setProblem(getErrorMessage(e, "Não foi possível ler o arquivo.")),
  });

  const split = useMutation({
    mutationFn: () => askRequest(draft.text, (done, total) => setProgress([done, total])),
    onMutate: () => {
      setProblem(null);
      setProgress([0, 1]);
    },
    onSuccess: (items) => {
      if (!items.length) return setProblem("Não achei nenhuma atividade neste texto. Diga o que precisa ser feito.");
      change({ rows: buildRows(items, ctx!) });
      setEditingText(false);
      if (items.length > MAX_REQUEST_ROWS) toast.warning(`Achei ${items.length} atividades e mostrei as primeiras ${MAX_REQUEST_ROWS}.`);
      requestAnimationFrame(() => reviewRef.current?.focus());
    },
    onError: (e) => setProblem(getErrorMessage(e, "A IA não respondeu. Tente de novo.")),
  });

  const create = useMutation({
    mutationFn: () => createRequests(draft.rows, when),
    onMutate: () => setProblem(null),
    onSuccess: ({ tasks, inbox }) => {
      const n = tasks + inbox;
      toast.success(
        when === "next"
          ? `${count(n)} no próximo planning.`
          : `${count(n)} ${n === 1 ? "criada" : "criadas"}.${inbox ? ` ${inbox} no Backlog sem projeto.` : ""}`
      );
      change(EMPTY_DRAFT);
      onOpenChange(false);
      for (const key of ["manager-sprints", "manager-sprint", "manager-request-context", "inbox-items", "roadmap_items"])
        queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => setProblem(getErrorMessage(e, "Não foi possível criar. Nada foi gravado, tente de novo.")),
  });

  const kept = draft.rows.filter((r) => r.keep);
  const doubts = kept.filter((r) => rowDoubts(r).length).length;
  const badTitle = kept.some((r) => r.title.trim().length < 2);
  const busy = readFile.isPending || split.isPending || create.isPending;
  const patchRow = (id: string, patch: Partial<RequestRow>) => change({ rows: latest.current.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  return (
    <Dialog open={open} onOpenChange={(v) => !create.isPending && onOpenChange(v)}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-5 pb-4 pt-5 text-left sm:px-6">
          <DialogTitle>Novo pedido</DialogTitle>
          <DialogDescription>A IA separa o pedido em atividades. Você confere e só depois elas são criadas.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-5 py-5 sm:px-6">
          {context.isError ? (
            <div className="py-8 text-center text-sm">
              <p className="text-destructive">{getErrorMessage(context.error, "Não foi possível abrir o pedido.")}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => context.refetch()}>
                Tentar de novo
              </Button>
            </div>
          ) : (
            <>
              <section>
                <StepTitle n={1}>Trazer o pedido</StepTitle>
                {editingText ? (
                  <>
                    <Textarea
                      className="min-h-[140px] max-h-[40dvh] text-sm leading-relaxed"
                      placeholder="Cole ou escreva o pedido. Exemplo: corrigir o erro no login do portal e criar o relatório mensal de vendas."
                      aria-label="Texto do pedido"
                      maxLength={MAX_REQUEST_TEXT}
                      value={draft.text}
                      onChange={(e) => change({ text: e.target.value })}
                      disabled={busy}
                    />
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                      <input
                        ref={fileRef}
                        type="file"
                        accept={REQUEST_ACCEPT}
                        className="hidden"
                        aria-label="Arquivo do pedido"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) readFile.mutate(file);
                        }}
                      />
                      <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
                        {readFile.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileUp className="mr-1.5 h-4 w-4" aria-hidden />}
                        {readFile.isPending ? "Lendo..." : "Enviar arquivo"}
                      </Button>
                      <span className="text-xs text-muted-foreground">Planilha, Word ou PDF</span>
                      <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
                        {draft.rows.length > 0 && (
                          <Button variant="ghost" onClick={() => setEditingText(false)} disabled={busy}>
                            Cancelar
                          </Button>
                        )}
                        <Button className="flex-1" onClick={() => split.mutate()} disabled={busy || !ctx || draft.text.trim().length < 3}>
                          {split.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" aria-hidden />}
                          {split.isPending
                            ? progress[1] > 1
                              ? `Lendo a parte ${progress[0] + 1} de ${progress[1]}...`
                              : "Separando..."
                            : draft.rows.length
                              ? "Separar de novo"
                              : "Separar atividades"}
                        </Button>
                      </div>
                    </div>
                    {draft.rows.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Separar de novo troca a lista que você já revisou.</p>}
                  </>
                ) : (
                  <div className="flex items-center gap-3 rounded-lg bg-secondary/60 px-3 py-2">
                    <p className="line-clamp-2 min-w-0 flex-1 text-sm text-muted-foreground">{draft.text}</p>
                    <Button variant="ghost" size="sm" onClick={() => setEditingText(true)} disabled={busy}>
                      <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Mudar
                    </Button>
                  </div>
                )}
                {editingText && !draft.rows.length && !!ctx?.waiting.length && <Waiting items={ctx.waiting} />}
              </section>

              {!editingText && ctx && (
                <>
                  <section className="motion-safe:animate-fade-up">
                    <StepTitle n={2} headingRef={reviewRef}>
                      Revisar tudo de uma vez
                    </StepTitle>
                    <p className="-mt-1 mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
                      {count(draft.rows.length)} {draft.rows.length === 1 ? "encontrada" : "encontradas"}
                      {doubts > 0 && (
                        <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">{doubts} para conferir</span>
                      )}
                    </p>
                    <ul className="divide-y rounded-xl border">
                      {draft.rows.map((r, n) => (
                        <li key={r.id} className="motion-safe:animate-fade-up" style={{ animationDelay: `${Math.min(n, 10) * 40}ms` }}>
                          <RequestRowCard
                            row={r}
                            ctx={ctx}
                            disabled={create.isPending}
                            onChange={(patch) => patchRow(r.id, patch)}
                            onProject={(projectId) => change({ rows: setRowProject(latest.current.rows, r.id, projectId, ctx) })}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section>
                    <StepTitle n={3}>Quando entram?</StepTitle>
                    <div role="radiogroup" aria-label="Quando entram" className="grid gap-3 sm:grid-cols-2">
                      <WhenOption
                        icon={Zap}
                        title="Agora, na sprint atual"
                        text={ctx.sprint ? "As pessoas recebem um aviso. Entram como não planejadas." : "Não há sprint em andamento."}
                        checked={when === "now"}
                        disabled={!ctx.sprint || create.isPending}
                        onSelect={() => change({ when: "now" })}
                      />
                      <WhenOption
                        icon={CalendarClock}
                        title="No próximo planning"
                        text="Ficam guardadas para o time planejar. Ninguém é avisado ainda."
                        checked={when === "next"}
                        disabled={create.isPending}
                        onSelect={() => change({ when: "next" })}
                      />
                    </div>
                  </section>
                </>
              )}
            </>
          )}
        </div>

        {(problem || (!editingText && ctx)) && (
          <div className="flex flex-col gap-3 border-t bg-background px-5 py-4 sm:flex-row sm:items-center sm:px-6">
            <p role="alert" className="min-w-0 flex-1 text-sm text-destructive">
              {problem ?? (badTitle ? "Há atividade marcada sem título." : "")}
            </p>
            {!editingText && (
              <Button onClick={() => create.mutate()} disabled={busy || !kept.length || badTitle}>
                {create.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" aria-hidden />}
                {create.isPending ? "Criando..." : kept.length ? `Criar ${count(kept.length)}` : "Marque uma atividade"}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StepTitle({ n, headingRef, children }: { n: number; headingRef?: React.Ref<HTMLHeadingElement>; children: React.ReactNode }) {
  return (
    <h3 ref={headingRef} tabIndex={-1} className="mb-3 flex items-center gap-2.5 text-base font-semibold focus:outline-none">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden>
        {n}
      </span>
      {children}
    </h3>
  );
}

function WhenOption({
  icon: Icon,
  title,
  text,
  checked,
  disabled,
  onSelect,
}: {
  icon: typeof Zap;
  title: string;
  text: string;
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
        checked ? "border-primary bg-primary/5" : "hover:border-primary/40"
      )}
    >
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors",
          checked ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"
        )}
      >
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{text}</span>
      </span>
    </button>
  );
}

/** O que ele já pediu e o time ainda não planejou. */
function Waiting({ items }: { items: { id: string; title: string; project: string | null }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-5 rounded-lg border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <CalendarClock className="h-4 w-4 shrink-0 text-info" aria-hidden />
        <span className="flex-1">
          {count(items.length)} {items.length === 1 ? "espera" : "esperam"} o próximo planning
        </span>
        <ChevronRight className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-90")} aria-hidden />
      </button>
      {open && (
        <ul className="max-h-56 divide-y overflow-y-auto border-t">
          {items.map((i) => (
            <li key={i.id} className="px-3 py-2 text-sm">
              {i.title}
              <span className="block text-xs text-muted-foreground">{i.project ?? "Sem projeto"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
