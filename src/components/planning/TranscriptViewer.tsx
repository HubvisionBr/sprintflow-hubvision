import { useMemo, useState } from "react";
import { ClipboardPaste, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { countWords, fold } from "@/lib/transcript";

const intFmt = new Intl.NumberFormat("pt-BR");

/** Texto da transcrição com busca sem acento (lista os trechos encontrados, com destaque). */
export function TranscriptViewer({ text }: { text: string }) {
  const [search, setSearch] = useState("");
  const matches = useMemo(() => {
    const q = fold(search.trim());
    if (q.length < 2) return null;
    return text.split("\n").filter((l) => fold(l).includes(q));
  }, [text, search]);

  return (
    <div className="space-y-3">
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
        <ul className="max-h-[420px] divide-y overflow-y-auto rounded-md border text-sm">
          {matches.slice(0, 300).map((line, i) => (
            <li key={i} className="px-3 py-2 leading-relaxed">
              <Highlight text={line} query={search.trim()} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/20 px-4 py-3 text-sm leading-relaxed">{text}</div>
      )}
    </div>
  );
}

/** Colar a transcrição de um projeto (vira uma parte nova; não apaga as outras). */
export function PasteDialog({
  open,
  onOpenChange,
  topicName,
  value,
  onChange,
  onSave,
  saving,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  topicName: string;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  saving: boolean;
}) {
  const words = countWords(value);
  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[720px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardPaste className="h-5 w-5 text-primary" /> Colar a transcrição · {topicName}
          </DialogTitle>
          <DialogDescription>Cole o texto da conversa sobre este projeto. Ele vira uma parte nova; as outras partes continuam.</DialogDescription>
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
