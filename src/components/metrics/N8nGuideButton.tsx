import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const PAYLOAD_EXAMPLE = `{
  "report_type": "daily",            // "daily" | "weekly"
  "channel": "whatsapp",
  "trigger": "cron",                 // "cron" | "manual"
  "period": { "key": "daily:2026-11-04", "start": "...", "end": "...", "label": "03/11 a 04/11" },
  "whatsapp_targets": ["5511999990000", "5511988880000"],   // semanal: ["<id do grupo>@g.us"]
  "subject": "Resumo diário da equipe · 04/11",
  "text": "*RESUMO DIÁRIO · 04/11 (quarta-feira)*\\n\\n📊 *Visão geral*\\n...",
  "document": null,                  // semanal: { "file_name": "...pdf", "mimetype": "application/pdf", "base64": "...", "caption": "..." }
  "metrics": { "done": 8, "hours": 12.5, "open": 5, "overdue": 2, "people": [...] }
}`;

const steps = [
  {
    title: "Webhook",
    body: (
      <>
        Método <code>POST</code>. Em <em>Authentication</em>, use <em>Header Auth</em> com o nome{" "}
        <code>x-sprintflow-secret</code> e o mesmo valor do campo “Segredo do webhook”. Em <em>Respond</em>, escolha{" "}
        <em>When Last Node Finishes</em>: assim, se o envio falhar, o SprintFlow fica sabendo e marca “Falhou” no
        histórico. Dá para usar o mesmo webhook nos dois relatórios.
      </>
    ),
  },
  {
    title: "Um item por destino",
    body: (
      <>
        Nó <em>Code</em> que transforma <code>{"{{ $json.body.whatsapp_targets }}"}</code> em um item por número
        (ou pelo grupo, no semanal). O diário leva o <code>text</code>; o semanal leva o PDF de{" "}
        <code>document</code> (em base64) e a legenda.
      </>
    ),
  },
  {
    title: "WhatsApp",
    body: (
      <>
        Nó <em>HTTP Request</em> para a API de WhatsApp de vocês, que roda uma vez por item. Na Evolution API:{" "}
        <code>POST /message/sendText/&lt;instância&gt;</code> para o texto e{" "}
        <code>POST /message/sendMedia/&lt;instância&gt;</code> com <code>mediatype: "document"</code> para o PDF. O
        fluxo pronto em <code>n8n/sprintflow-relatorios.workflow.json</code> já escolhe o certo.
      </>
    ),
  },
];

/** Passo a passo do lado do n8n: o SprintFlow monta e agenda, o n8n só entrega. */
export function N8nGuideButton() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="link" size="sm" className="h-auto p-0">
          Como ligar no n8n
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Como ligar no n8n</DialogTitle>
          <DialogDescription>O SprintFlow monta e agenda o relatório; o n8n só entrega no WhatsApp.</DialogDescription>
        </DialogHeader>
        <ol className="min-w-0 space-y-3 text-sm">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {i + 1}
              </span>
              <div className="min-w-0 leading-relaxed [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs">
                <span className="font-medium">{s.title}.</span> {s.body}
              </div>
            </li>
          ))}
        </ol>
        <div className="min-w-0">
          <p className="mb-2 text-xs font-medium text-muted-foreground">O que chega no webhook</p>
          <pre className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-4 text-xs leading-relaxed">
            {PAYLOAD_EXAMPLE}
          </pre>
        </div>
      </DialogContent>
    </Dialog>
  );
}
