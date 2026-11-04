import { Loader2, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type PreviewContent = {
  title: string;
  subject: string | null;
  meta?: string;
  text: string | null;
  html: string | null;
  warning?: string | null;
};

/** Mostra o relatório do jeito que ele sai: e-mail renderizado ou o texto do WhatsApp. */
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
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
            {content.html ? (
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

function TextBlock({ text }: { text: string | null }) {
  return (
    <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-4 font-sans text-sm leading-relaxed">
      {text || "—"}
    </pre>
  );
}
