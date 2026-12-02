import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ClipboardPaste, FileText, FileUp, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { notifyError } from "@/lib/errors";
import {
  TRANSCRIPT_ACCEPT,
  TRANSCRIPT_SOURCE_LABEL,
  countWords,
  deleteTranscript,
  fetchTranscript,
  fold,
  lastTimestamp,
  readTranscriptFile,
  saveTranscript,
} from "@/lib/transcript";
import { cn } from "@/lib/utils";
import { RecordingPanel } from "@/components/planning/RecordingPanel";
import { AiSuggestPanel } from "@/components/planning/AiSuggestPanel";

const intFmt = new Intl.NumberFormat("pt-BR");

/**
 * Etapa "Reunião": a transcrição da reunião do planning. Cola o texto ou sobe o arquivo do
 * Meet (.txt, .vtt, .docx) ou sobe a gravação (vídeo/áudio) para a IA transcrever. Só o Admin vê.
 */
export function TranscriptStep({
  planningId,
  onOpenAiSettings,
  onGoToActivities,
}: {
  planningId: string;
  onOpenAiSettings: () => void;
  onGoToActivities: () => void;
}) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [search, setSearch] = useState("");

  const { data: transcript, isPending } = useQuery({
    queryKey: ["planning-transcript", planningId],
    queryFn: () => fetchTranscript(planningId),
    meta: { silent: true },
    retry: false,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["planning-transcript", planningId] });

  const save = useMutation({
    mutationFn: (input: Parameters<typeof saveTranscript>[1]) => saveTranscript(planningId, input),
    onSuccess: () => {
      refresh();
      setPasteOpen(false);
      setPasted("");
      toast.success("Transcrição salva.");
    },
    onError: (e) => notifyError(e),
  });

  const remove = useMutation({
    mutationFn: () => deleteTranscript(planningId),
    onSuccess: () => {
      refresh();
      toast.success("Transcrição excluída.");
    },
    onError: (e) => notifyError(e),
  });

  const [reading, setReading] = useState(false);
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      const content = await readTranscriptFile(file);
      save.mutate({ source: "file", file_name: file.name, content });
    } catch (e) {
      notifyError(e, "Não foi possível ler o arquivo.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const content = transcript?.content ?? "";
  const stats = useMemo(() => ({ words: countWords(content), until: lastTimestamp(content) }), [content]);
  const matches = useMemo(() => {
    const q = fold(search.trim());
    if (q.length < 2) return null;
    return content.split("\n").filter((l) => fold(l).includes(q));
  }, [content, search]);

  const busy = save.isPending || reading;
  const fileInput = (
    <input ref={fileRef} type="file" accept={TRANSCRIPT_ACCEPT} className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
  );

  if (isPending) return <Skeleton className="h-48 rounded-xl" />;

  if (!transcript) {
    return (
      <div className="space-y-3">
        {fileInput}
        <p className="text-sm text-muted-foreground">
          Traga a transcrição da reunião. Ela fica só com o Admin e é a base para a IA sugerir as atividades (próxima etapa).
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <OptionCard
            icon={ClipboardPaste}
            title="Colar o texto"
            text="Copie a transcrição do Meet (documento do Google) e cole aqui."
            action="Colar texto"
            onClick={() => setPasteOpen(true)}
            disabled={busy}
          />
          <OptionCard
            icon={FileUp}
            title="Subir o arquivo"
            text="Arquivo .txt, .vtt (legenda) ou .docx (Word / Google Docs baixado)."
            action={reading ? "Lendo..." : "Escolher arquivo"}
            onClick={() => fileRef.current?.click()}
            disabled={busy}
          />
        </div>
        <RecordingPanel planningId={planningId} onOpenAiSettings={onOpenAiSettings} />
        <PasteDialog open={pasteOpen} onOpenChange={setPasteOpen} value={pasted} onChange={setPasted} saving={save.isPending} onSave={() => save.mutate({ source: "paste", file_name: null, content: pasted })} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {fileInput}
      <AiSuggestPanel planningId={planningId} onOpenAiSettings={onOpenAiSettings} onGoToActivities={onGoToActivities} />
      <RecordingPanel planningId={planningId} onOpenAiSettings={onOpenAiSettings} />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <FileText className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Transcrição da reunião</p>
            <p className="truncate text-xs text-muted-foreground">
              {TRANSCRIPT_SOURCE_LABEL[transcript.source] ?? transcript.source}
              {transcript.file_name && ` · ${transcript.file_name}`} · {intFmt.format(stats.words)} palavras
              {stats.until && ` · até ${stats.until}`} · salva em {format(new Date(transcript.updated_at), "dd/MM 'às' HH:mm")}
            </p>
          </div>
          <div className="flex gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={busy}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> {reading ? "Lendo..." : "Trocar"}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setPasteOpen(true)}>
                  <ClipboardPaste className="mr-2 h-4 w-4" /> Colar outro texto
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => fileRef.current?.click()}>
                  <FileUp className="mr-2 h-4 w-4" /> Subir outro arquivo
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              <span className="sr-only">Excluir transcrição</span>
            </Button>
          </div>
        </div>

        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Buscar na transcrição" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {matches && (
              <span className="text-xs text-muted-foreground">
                {matches.length ? `${matches.length} ${matches.length === 1 ? "trecho" : "trechos"}` : "Nada encontrado"}
              </span>
            )}
          </div>

          {matches ? (
            <ul className="max-h-[480px] divide-y overflow-y-auto rounded-md border text-sm">
              {matches.slice(0, 300).map((line, i) => (
                <li key={i} className="px-3 py-2 leading-relaxed">
                  <Highlight text={line} query={search.trim()} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="max-h-[480px] overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/20 px-4 py-3 text-sm leading-relaxed">
              {content}
            </div>
          )}
        </div>
      </Card>

      <PasteDialog
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        value={pasted}
        onChange={setPasted}
        saving={save.isPending}
        replacing
        onSave={() => save.mutate({ source: "paste", file_name: null, content: pasted })}
      />
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir a transcrição?</AlertDialogTitle>
            <AlertDialogDescription>O texto some deste planning. As atividades não são mexidas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => remove.mutate()}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function OptionCard({
  icon: Icon,
  title,
  text,
  action,
  onClick,
  disabled,
}: {
  icon: typeof FileText;
  title: string;
  text: string;
  action: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <Card className={cn("flex flex-col gap-3 p-4", disabled && !onClick && "opacity-60")}>
      <div className="flex items-center gap-2">
        <div className="rounded-lg bg-primary/10 p-2">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <p className="font-semibold">{title}</p>
      </div>
      <p className="flex-1 text-sm text-muted-foreground">{text}</p>
      <Button variant={onClick ? "outline" : "ghost"} onClick={onClick} disabled={disabled} className="self-start">
        {action}
      </Button>
    </Card>
  );
}

function PasteDialog({
  open,
  onOpenChange,
  value,
  onChange,
  onSave,
  saving,
  replacing,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  saving: boolean;
  replacing?: boolean;
}) {
  const words = countWords(value);
  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[720px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardPaste className="h-5 w-5 text-primary" /> Colar a transcrição
          </DialogTitle>
          <DialogDescription>
            {replacing ? "Substitui a transcrição atual. " : ""}Cole o texto inteiro da reunião, do jeito que veio do Meet.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={14}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={"00:00:05 Jean: Bom dia, pessoal...\n00:01:12 Ana: Essa semana eu fico com..."}
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">{intFmt.format(words)} palavras</p>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={onSave} disabled={!value.trim() || saving}>
            {saving ? "Salvando..." : "Salvar transcrição"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  // Busca sem acento e sem maiúsculas: compara letra a letra na versão "dobrada" do texto.
  const q = fold(query);
  const chars = [...text];
  const folded = chars.map((c) => fold(c) || c);
  if (q.length < 2 || folded.some((c) => c.length !== 1)) return <>{text}</>;
  const flat = folded.join("");
  const parts: { t: string; hit: boolean }[] = [];
  let i = 0;
  for (let at = flat.indexOf(q); at >= 0; at = flat.indexOf(q, at + q.length)) {
    if (at > i) parts.push({ t: chars.slice(i, at).join(""), hit: false });
    parts.push({ t: chars.slice(at, at + q.length).join(""), hit: true });
    i = at + q.length;
  }
  if (i < chars.length) parts.push({ t: chars.slice(i).join(""), hit: false });
  return (
    <>
      {parts.map((p, k) =>
        p.hit ? (
          <mark key={k} className="rounded bg-primary/15 px-0.5 text-foreground">
            {p.t}
          </mark>
        ) : (
          <span key={k}>{p.t}</span>
        )
      )}
    </>
  );
}
