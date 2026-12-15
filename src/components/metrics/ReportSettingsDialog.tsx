import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  formatWhatsapp,
  invokeTeamReports,
  parseWhatsappNumbers,
  reportMeta,
  type ReportSettings,
  type ReportType,
} from "@/lib/team-reports";
import { DAY_END_HOUR } from "../../../supabase/functions/team-reports/format";
import { AdvancedFields, DispatchDialog, ScheduleFields } from "./DispatchDialog";
import { N8nGuideButton } from "./N8nGuideButton";

/** O diário fecha a conta do dia às 18h: antes disso sairia incompleto. */
const dailyHours = Array.from({ length: 24 - DAY_END_HOUR }, (_, i) => DAY_END_HOUR + i);

/**
 * Configuração do resumo diário ou do relatório semanal. Monte só quando abrir (o formulário
 * começa do que está salvo). Ligar e desligar fica na lista, não aqui.
 */
export function ReportSettingsDialog({
  settings,
  onClose,
  onPreview,
  children,
}: {
  settings: ReportSettings;
  onClose: () => void;
  onPreview: (type: ReportType) => void;
  /** Conteúdo próprio do relatório (ex.: os projetos do semanal). */
  children?: ReactNode;
}) {
  const type = settings.report_type as ReportType;
  const meta = reportMeta[type];
  const isDaily = type === "daily";
  const queryClient = useQueryClient();

  const [sendHour, setSendHour] = useState(settings.send_hour);
  const [weekdays, setWeekdays] = useState<string[]>(settings.weekdays.map(String));
  const [recipients, setRecipients] = useState(settings.recipients.map(formatWhatsapp).join("\n"));
  const [group, setGroup] = useState(settings.whatsapp_target ?? "");
  const [webhookUrl, setWebhookUrl] = useState(settings.webhook_url ?? "");
  const [webhookSecret, setWebhookSecret] = useState(settings.webhook_secret ?? "");
  const [confirmSend, setConfirmSend] = useState(false);

  const numbers = parseWhatsappNumbers(recipients);
  const days = weekdays.map(Number).sort((a, b) => a - b);
  const dirty =
    sendHour !== settings.send_hour ||
    days.join(",") !== [...settings.weekdays].sort((a, b) => a - b).join(",") ||
    (isDaily
      ? numbers.invalid.length > 0 || numbers.valid.join(",") !== settings.recipients.join(",")
      : group.trim() !== (settings.whatsapp_target ?? "")) ||
    webhookUrl.trim() !== (settings.webhook_url ?? "") ||
    webhookSecret.trim() !== (settings.webhook_secret ?? "");

  const save = useMutation({
    mutationFn: async () => {
      if (isDaily && numbers.invalid.length) throw new Error(`Número inválido: ${numbers.invalid.join(", ")}`);
      if (!days.length) throw new Error("Escolha pelo menos um dia da semana.");
      const url = webhookUrl.trim();
      if (url && !/^https?:\/\//i.test(url)) throw new Error("O webhook precisa começar com http:// ou https://");
      // Ligado não pode ficar sem o que precisa para sair.
      if (settings.enabled) {
        if (!url) throw new Error("O envio está ligado: informe o webhook do n8n.");
        if (isDaily && !numbers.valid.length) throw new Error("O envio está ligado: informe pelo menos um número.");
        if (!isDaily && !group.trim()) throw new Error("O envio está ligado: informe o grupo do WhatsApp.");
      }
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("report_settings")
        .update({
          send_hour: sendHour,
          weekdays: days,
          ...(isDaily ? { recipients: numbers.valid } : { whatsapp_target: group.trim() || null }),
          webhook_url: url || null,
          webhook_secret: webhookSecret.trim() || null,
          updated_by: auth.user?.id ?? null,
        })
        .eq("report_type", type);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["report-settings"] });
      toast.success("Configuração salva");
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  const sendNow = useMutation({
    mutationFn: () => invokeTeamReports<{ status: string }>({ mode: "send", type }),
    onSuccess: () => toast.success(isDaily ? "Resumo enviado" : "Relatório enviado"),
    onError: (e) => notifyError(e, "Não foi possível enviar o relatório."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["report-runs"] }),
  });

  return (
    <>
      <DispatchDialog
        open
        onOpenChange={(v) => !v && !save.isPending && onClose()}
        title={meta.title}
        description={meta.description}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => onPreview(type)} title="Ver como vai sair, sem enviar">
              Prévia
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmSend(true)}
              disabled={sendNow.isPending || dirty || !settings.webhook_url}
              title={dirty ? "Salve as alterações antes de enviar" : undefined}
            >
              {sendNow.isPending ? "Enviando..." : "Enviar agora"}
            </Button>
            <Button size="sm" className="ml-auto" onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
              {save.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </>
        }
      >
        <ScheduleFields
          id={type}
          hour={sendHour}
          onHourChange={setSendHour}
          weekdays={weekdays}
          onWeekdaysChange={setWeekdays}
          hours={isDaily ? dailyHours : undefined}
        />

        {isDaily && (
          <div className="space-y-2">
            <Label htmlFor="daily-recipients">WhatsApp dos gestores</Label>
            <Textarea
              id="daily-recipients"
              rows={3}
              value={recipients}
              onChange={(e) => setRecipients(e.target.value)}
              placeholder={"(11) 99999-0000\n(11) 98888-0000"}
            />
            <p className={cn("text-xs", numbers.invalid.length ? "text-destructive" : "text-muted-foreground")}>
              {numbers.invalid.length
                ? `Não parece número de WhatsApp: ${numbers.invalid.join(", ")}`
                : "Um número por linha, com DDD."}
            </p>
          </div>
        )}

        {children}

        <AdvancedFields
          id={type}
          defaultOpen={!settings.webhook_url || (!isDaily && !settings.whatsapp_target)}
          url={webhookUrl}
          onUrlChange={setWebhookUrl}
          secret={webhookSecret}
          onSecretChange={setWebhookSecret}
        >
          {!isDaily && (
            <div className="space-y-2">
              <Label htmlFor="weekly-target">Grupo do WhatsApp</Label>
              <Input
                id="weekly-target"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                placeholder="120363000000000000@g.us"
                className="font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">Código do grupo na Evolution API. Termina em @g.us.</p>
            </div>
          )}
          <N8nGuideButton />
        </AdvancedFields>
      </DispatchDialog>

      <AlertDialog open={confirmSend} onOpenChange={setConfirmSend}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar {meta.title.toLowerCase()} agora?</AlertDialogTitle>
            <AlertDialogDescription>
              {isDaily
                ? `O resumo vai para o WhatsApp de ${settings.recipients.map(formatWhatsapp).join(", ") || "ninguém (sem números)"}.`
                : "O relatório vai para o grupo geral do WhatsApp."}{" "}
              O envio automático continua no horário dele.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => sendNow.mutate()}>Enviar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
