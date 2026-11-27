import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Eye, Link2, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { notifyError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import {
  invokeTeamReports,
  formatWhatsapp,
  parseWhatsappNumbers,
  reportMeta,
  weekdayShort,
  type ReportSettings,
  type ReportType,
} from "@/lib/team-reports";
import { dispatchAnchor, reportIcon } from "./dispatch";

const hours = Array.from({ length: 24 }, (_, h) => h);

export function ReportSettingsCard({
  settings,
  onPreview,
  suggestedGroup,
  children,
}: {
  settings: ReportSettings;
  onPreview: (type: ReportType) => void;
  /** Mensagem personalizada: o grupo do relatório semanal, para usar com um clique. */
  suggestedGroup?: string | null;
  /** Conteúdo extra do relatório, depois do destino (ex.: os projetos do semanal). */
  children?: ReactNode;
}) {
  const type = settings.report_type as ReportType;
  const meta = reportMeta[type];
  const isDaily = type === "daily";
  const isCustom = type === "custom";
  const isWeekly = type === "weekly";
  /** Personalizada: a mensagem. Semanal: o texto complementar do PDF ("Principais entregas"). */
  const hasMessage = isCustom || isWeekly;
  const queryClient = useQueryClient();

  const [enabled, setEnabled] = useState(settings.enabled);
  const [sendHour, setSendHour] = useState(settings.send_hour);
  const [weekdays, setWeekdays] = useState<string[]>(settings.weekdays.map(String));
  const [recipients, setRecipients] = useState(settings.recipients.map(formatWhatsapp).join("\n"));
  const [whatsappTarget, setWhatsappTarget] = useState(settings.whatsapp_target ?? "");
  const [webhookUrl, setWebhookUrl] = useState(settings.webhook_url ?? "");
  const [webhookSecret, setWebhookSecret] = useState(settings.webhook_secret ?? "");
  const [message, setMessage] = useState(settings.message_text ?? "");
  const [confirmSend, setConfirmSend] = useState(false);
  // A conexão é igual nos três disparos e raramente muda: fica recolhida quando já está feita.
  const [connectionOpen, setConnectionOpen] = useState(!settings.webhook_url);

  // Recarregou do banco (ex.: depois de salvar): o formulário acompanha.
  useEffect(() => {
    setEnabled(settings.enabled);
    setSendHour(settings.send_hour);
    setWeekdays(settings.weekdays.map(String));
    setRecipients(settings.recipients.map(formatWhatsapp).join("\n"));
    setWhatsappTarget(settings.whatsapp_target ?? "");
    setWebhookUrl(settings.webhook_url ?? "");
    setWebhookSecret(settings.webhook_secret ?? "");
    setMessage(settings.message_text ?? "");
  }, [settings]);

  const numbers = parseWhatsappNumbers(recipients);
  const sortedWeekdays = weekdays.map(Number).sort((a, b) => a - b);
  const dirty =
    enabled !== settings.enabled ||
    sendHour !== settings.send_hour ||
    sortedWeekdays.join(",") !== [...settings.weekdays].sort((a, b) => a - b).join(",") ||
    (isDaily && numbers.valid.join(",") !== settings.recipients.join(",")) ||
    (!isDaily && whatsappTarget.trim() !== (settings.whatsapp_target ?? "")) ||
    webhookUrl.trim() !== (settings.webhook_url ?? "") ||
    webhookSecret.trim() !== (settings.webhook_secret ?? "") ||
    (hasMessage && message.trim() !== (settings.message_text ?? "").trim());

  const save = useMutation({
    mutationFn: async () => {
      if (isDaily && numbers.invalid.length) throw new Error(`Número inválido: ${numbers.invalid.join(", ")}`);
      if (!sortedWeekdays.length) throw new Error("Escolha pelo menos um dia da semana.");
      const url = webhookUrl.trim();
      if (url && !/^https?:\/\//i.test(url)) throw new Error("O webhook precisa começar com http:// ou https://");
      if (enabled && !url) throw new Error("Informe o webhook do n8n para ligar o envio automático.");
      if (enabled && isDaily && !numbers.valid.length) {
        throw new Error("Informe pelo menos um número de WhatsApp para ligar o envio automático.");
      }
      if (enabled && !isDaily && !whatsappTarget.trim()) {
        throw new Error("Informe o grupo do WhatsApp para ligar o envio automático.");
      }
      if (enabled && isCustom && !message.trim()) {
        throw new Error("Escreva a mensagem para ligar o envio automático.");
      }
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("report_settings")
        .update({
          enabled,
          send_hour: sendHour,
          weekdays: sortedWeekdays,
          recipients: isDaily ? numbers.valid : settings.recipients,
          whatsapp_target: isDaily ? settings.whatsapp_target : whatsappTarget.trim() || null,
          webhook_url: url || null,
          webhook_secret: webhookSecret.trim() || null,
          ...(hasMessage ? { message_text: message.trim() || null } : {}),
          updated_by: auth.user?.id ?? null,
        })
        .eq("report_type", type);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["report-settings"] });
      toast.success("Configuração salva");
    },
    onError: (e) => notifyError(e),
  });

  const sendNow = useMutation({
    mutationFn: () => invokeTeamReports<{ status: string }>({ mode: "send", type }),
    onSuccess: () => {
      toast.success(
        isDaily ? "Resumo enviado para o n8n" : isCustom ? "Mensagem enviada para o n8n" : "Relatório enviado para o n8n"
      );
    },
    onError: (e) => notifyError(e, "Não foi possível enviar o relatório."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["report-runs"] }),
  });

  const ChannelIcon = reportIcon[type];
  const webhookHost = (() => {
    try {
      return settings.webhook_url ? new URL(settings.webhook_url).host : null;
    } catch {
      return settings.webhook_url;
    }
  })();

  return (
    <Card id={dispatchAnchor(type)} className="flex min-w-0 scroll-mt-24 flex-col gap-5 p-4 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <ChannelIcon className="h-4 w-4 shrink-0 text-primary" />
            {meta.title}
          </h3>
          <p className="mt-0.5 text-xs font-medium text-primary/80">{meta.channel}</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{meta.description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Label htmlFor={`${type}-enabled`} className="text-xs text-muted-foreground">
            {enabled ? "Automático" : "Desligado"}
          </Label>
          <Switch id={`${type}-enabled`} checked={enabled} onCheckedChange={setEnabled} />
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-3 rounded-lg bg-muted/30 p-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Horário</Label>
          <Select value={String(sendHour)} onValueChange={(v) => setSendHour(Number(v))}>
            <SelectTrigger className="h-9 w-[96px] bg-background">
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
        <div className="min-w-0 space-y-1.5">
          <Label className="text-xs">Dias</Label>
          <ToggleGroup
            type="multiple"
            value={weekdays}
            onValueChange={setWeekdays}
            className="flex-wrap justify-start gap-1"
          >
            {weekdayShort.map((label, d) => (
              <ToggleGroupItem
                key={d}
                value={String(d)}
                size="sm"
                className="h-9 w-10 border border-border bg-background text-xs data-[state=on]:border-primary/40 data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
              >
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>

      {isDaily ? (
        <div className="space-y-1.5">
          <Label htmlFor="daily-recipients" className="text-xs">
            WhatsApp dos gestores
          </Label>
          <Textarea
            id="daily-recipients"
            rows={3}
            value={recipients}
            onChange={(e) => setRecipients(e.target.value)}
            placeholder={"(11) 99999-0000\n(11) 98888-0000"}
            className="font-mono text-xs"
          />
          <p className={cn("text-xs", numbers.invalid.length ? "text-destructive" : "text-muted-foreground")}>
            {numbers.invalid.length
              ? `Não parece número de WhatsApp: ${numbers.invalid.join(", ")}`
              : "Um número por linha, com DDD. Cada gestor recebe o resumo no próprio WhatsApp."}
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${type}-target`} className="text-xs">
              Grupo do WhatsApp
            </Label>
            {isCustom && suggestedGroup && whatsappTarget.trim() !== suggestedGroup && (
              <button
                type="button"
                className="text-xs font-medium text-primary hover:underline"
                onClick={() => setWhatsappTarget(suggestedGroup)}
              >
                Usar o grupo do semanal
              </button>
            )}
          </div>
          <Input
            id={`${type}-target`}
            value={whatsappTarget}
            onChange={(e) => setWhatsappTarget(e.target.value)}
            placeholder="120363000000000000@g.us"
            className="font-mono text-xs"
          />
          <p className="text-xs text-muted-foreground">
            ID do grupo do jeito que o n8n usa para enviar (na Evolution API, termina em @g.us).
          </p>
        </div>
      )}

      {children}

      {isWeekly && (
        <div className="space-y-1.5">
          <Label htmlFor="weekly-highlights" className="text-xs">
            Texto complementar do PDF
          </Label>
          <Textarea
            id="weekly-highlights"
            rows={6}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={"Principais entregas da semana\nProjeto X: o que foi entregue.\nProjeto Y: outra novidade."}
            className="text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Opcional. Sai no fim do PDF: a 1ª linha (sem &quot;:&quot;) vira o título e cada linha &quot;Título: descrição&quot;
            vira um item. Apague depois do envio para não repetir na semana seguinte.
          </p>
        </div>
      )}

      {isCustom && (
        <div className="space-y-1.5">
          <Label htmlFor="custom-message" className="text-xs">
            Mensagem
          </Label>
          <Textarea
            id="custom-message"
            rows={6}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={"Bom fim de semana, time! 🚀\nNão esqueçam de atualizar as tarefas no SprintFlow."}
            className="text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Vai do jeito que está escrito. No WhatsApp, *negrito* e _itálico_ funcionam. {message.trim().length} caracteres.
          </p>
        </div>
      )}

      <Collapsible open={connectionOpen} onOpenChange={setConnectionOpen}>
        <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 rounded-md text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex min-w-0 items-center gap-1.5">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="shrink-0 font-medium">Conexão com o n8n</span>
            <span
              className={cn("truncate", webhookHost ? "text-muted-foreground" : "text-destructive")}
              title={settings.webhook_url ?? undefined}
            >
              · {webhookHost ? `${webhookHost}${settings.webhook_secret ? " · com segredo" : ""}` : "não configurada"}
            </span>
          </span>
          <ChevronDown
            className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", connectionOpen && "rotate-180")}
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="grid gap-4 pt-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${type}-webhook`} className="text-xs">
            Webhook do n8n
          </Label>
          <Input
            id={`${type}-webhook`}
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://n8n.empresa.com/webhook/sprintflow-relatorios"
            className="font-mono text-xs"
          />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${type}-secret`} className="text-xs">
            Segredo do webhook <span className="text-muted-foreground">(opcional)</span>
          </Label>
          <Input
            id={`${type}-secret`}
            type="password"
            autoComplete="off"
            value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)}
            placeholder="vai no header x-sprintflow-secret"
            className="font-mono text-xs"
          />
        </div>
        </CollapsibleContent>
      </Collapsible>

      <div className="mt-auto space-y-3 border-t border-border/70 pt-4">
        {dirty && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Alterações não salvas
          </p>
        )}
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-8 px-2.5" onClick={() => onPreview(type)} title="Ver como vai sair, sem enviar">
            <Eye className="mr-1.5 h-3.5 w-3.5" /> Prévia
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2.5"
            onClick={() => setConfirmSend(true)}
            disabled={sendNow.isPending || dirty || !settings.webhook_url}
            title={dirty ? "Salve as alterações antes de enviar" : !settings.webhook_url ? "Configure o webhook primeiro" : undefined}
          >
            <Send className="mr-1.5 h-3.5 w-3.5" /> {sendNow.isPending ? "Enviando..." : "Enviar agora"}
          </Button>
          <Button size="sm" className="ml-auto h-8" onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
            <Save className="mr-1.5 h-3.5 w-3.5" /> {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </div>

      <AlertDialog open={confirmSend} onOpenChange={setConfirmSend}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar {meta.title.toLowerCase()} agora?</AlertDialogTitle>
            <AlertDialogDescription>
              {isDaily
                ? `O resumo vai no WhatsApp de ${settings.recipients.map(formatWhatsapp).join(", ") || "ninguém (sem números)"}.`
                : `${isCustom ? "A mensagem" : "O relatório"} vai para o grupo ${settings.whatsapp_target || "(sem grupo configurado)"}.`}{" "}
              Esse envio manual não substitui o automático do dia.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => sendNow.mutate()}>Enviar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
