import { useEffect, useMemo } from "react";
import { Loader2, AlertTriangle, Download, FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ReportDocument } from "@/lib/team-reports";

export type PreviewContent = {
  title: string;
  subject: string | null;
  meta?: string;
  text: string | null;
  html: string | null;
  /** Semanal: o PDF que vai para o grupo (só na pré-visualização; o histórico guarda o texto). */
  document?: ReportDocument | null;
  warning?: string | null;
};

/** Mostra o relatório do jeito que ele sai: o PDF com a legenda, o e-mail ou o texto do WhatsApp. */
export function ReportPreviewDialog({
  open,
  onOpenChange,
  loading,
  content,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loading: boolean;
  content: PreviewContent | null;
}) {
  const doc = content?.document ?? null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={doc ? "max-w-4xl" : "max-w-3xl"}>
        <DialogHeader>
          <DialogTitle>{content?.title ?? "Pré-visualização"}</DialogTitle>
          <DialogDescription>
            {content?.subject}
            {content?.meta ? ` · ${content.meta}` : ""}
          </DialogDescription>
        </DialogHeader>

        {loading || !content ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Gerando relatório" />
          </div>
        ) : (
          <div className="space-y-3">
            {content.warning && (
              <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {content.warning}
              </p>
            )}
            {doc ? (
              <PdfPreview doc={doc} text={content.text} />
            ) : content.html ? (
              <Tabs defaultValue="html">
                <TabsList>
                  <TabsTrigger value="html">E-mail</TabsTrigger>
                  <TabsTrigger value="text">Texto</TabsTrigger>
                </TabsList>
                <TabsContent value="html">
                  <iframe
                    title="Pré-visualização do e-mail"
                    srcDoc={content.html}
                    sandbox=""
                    className="h-[60vh] w-full rounded-lg border border-border bg-white"
                  />
                </TabsContent>
                <TabsContent value="text">
                  <TextBlock text={content.text} />
                </TabsContent>
              </Tabs>
            ) : (
              <TextBlock text={content.text} />
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** base64 → blob: URL do PDF (liberado quando o diálogo fecha ou o PDF muda). */
function usePdfUrl(base64: string) {
  const url = useMemo(() => {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  }, [base64]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return url;
}

function PdfPreview({ doc, text }: { doc: ReportDocument; text: string | null }) {
  const url = usePdfUrl(doc.base64);
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_15rem]">
      <iframe
        title="Pré-visualização do PDF"
        src={`${url}#view=FitH&toolbar=0`}
        className="h-[65vh] w-full rounded-lg border border-border bg-white"
      />
      <div className="space-y-4 text-sm">
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Arquivo</p>
          <p className="flex items-start gap-2 break-all font-medium">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            {doc.file_name}
          </p>
          <Button asChild variant="outline" size="sm" className="w-full">
            <a href={url} download={doc.file_name}>
              <Download className="mr-2 h-4 w-4" />
              Baixar PDF
            </a>
          </Button>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Legenda no WhatsApp</p>
          <TextBlock text={doc.caption} compact />
        </div>
        {text && (
          <details className="group">
            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
              Versão em texto (fica no histórico)
            </summary>
            <div className="mt-2">
              <TextBlock text={text} compact />
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

function TextBlock({ text, compact = false }: { text: string | null; compact?: boolean }) {
  return (
    <pre
      className={`overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 font-sans leading-relaxed ${
        compact ? "max-h-56 p-3 text-xs" : "max-h-[60vh] p-4 text-sm"
      }`}
    >
      {text || "—"}
    </pre>
  );
}
