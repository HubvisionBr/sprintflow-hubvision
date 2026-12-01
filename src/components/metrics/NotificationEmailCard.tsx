import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Eye, EyeOff, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { notifyError } from "@/lib/errors";
import { cn } from "@/lib/utils";

type LogRow = { recipient_email: string; status: string; error_message: string | null; created_at: string };

const statusLabel: Record<string, { label: string; className: string }> = {
  sent: { label: "Enviado", className: "bg-success/15 text-success" },
  pending: { label: "Na fila", className: "bg-muted text-muted-foreground" },
  failed: { label: "Falhou", className: "bg-destructive/15 text-destructive" },
  dlq: { label: "Desistiu", className: "bg-destructive/15 text-destructive" },
  suppressed: { label: "Bloqueado", className: "bg-warning/15 text-warning" },
  bounced: { label: "Voltou", className: "bg-destructive/15 text-destructive" },
  complained: { label: "Spam", className: "bg-destructive/15 text-destructive" },
};

async function invokeNotificationsEmail<T>(mode: "test" | "status"): Promise<T> {
  const { data, error } = await supabase.functions.invoke("notifications-email", { body: { mode } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error ?? "Não foi possível falar com o serviço de e-mail.");
    }
    throw error;
  }
  return data as T;
}

/**
 * Cartão "E-mail dos avisos" (Métricas › Disparos, só Admin): webhook do n8n que envia,
 * liga/desliga, e-mail de teste para o próprio Admin e os últimos envios.
 */
export function NotificationEmailCard() {
  const queryClient = useQueryClient();

  const { data: settings, isError: settingsMissing } = useQuery({
    queryKey: ["notification-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("notification_settings").select("*").maybeSingle();
      if (error) throw error;
      return data;
    },
    retry: false,
    meta: { silent: true },
  });

  // Registro dos envios: vem da edge function (a tabela só o servidor lê).
  const { data: status, isError: functionMissing, refetch } = useQuery({
    queryKey: ["notification-email-status"],
    queryFn: () => invokeNotificationsEmail<{ log: LogRow[] }>("status"),
    retry: false,
    refetchInterval: 30_000,
    meta: { silent: true },
  });

  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  useEffect(() => {
    setWebhookUrl(settings?.webhook_url ?? "");
    setWebhookSecret(settings?.webhook_secret ?? "");
  }, [settings?.webhook_url, settings?.webhook_secret]);

  const webhookDirty =
    !!settings &&
    (webhookUrl.trim() !== (settings.webhook_url ?? "") || webhookSecret.trim() !== (settings.webhook_secret ?? ""));
  const hasWebhook = !!settings?.webhook_url;

  const saveWebhook = useMutation({
    mutationFn: async () => {
      const url = webhookUrl.trim();
      if (url && !/^https?:\/\/\S+$/i.test(url)) throw new Error("O webhook precisa começar com http:// ou https://");
      const { error } = await supabase
        .from("notification_settings")
        .update({ webhook_url: url || null, webhook_secret: webhookSecret.trim() || null })
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notification-settings"] });
      toast.success("Webhook salvo.");
    },
    onError: (e) => notifyError(e),
  });

  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (enabled && !hasWebhook) throw new Error("Salve o webhook do n8n antes de ligar.");
      const { error } = await supabase.from("notification_settings").update({ email_enabled: enabled }).eq("id", true);
      if (error) throw error;
    },
    onSuccess: (_d, enabled) => {
      queryClient.invalidateQueries({ queryKey: ["notification-settings"] });
      toast.success(enabled ? "E-mail dos avisos ligado." : "E-mail dos avisos desligado.");
    },
    onError: (e) => notifyError(e),
  });

  const test = useMutation({
    mutationFn: () => invokeNotificationsEmail<{ to: string }>("test"),
    onSuccess: (r) => {
      toast.success(`O n8n recebeu o e-mail de teste para ${r.to}. Confira a caixa de entrada (e o spam).`);
      refetch();
    },
    onError: (e) => {
      notifyError(e, "Não foi possível mandar o e-mail de teste.");
      refetch();
    },
  });

  const log = status?.log ?? [];

  return (
    <Card className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold">
            <Mail className="h-4 w-4 text-primary" /> E-mail dos avisos
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Cada aviso do sino (impedimento, tarefa nova, tarefa destravada) também vai por e-mail para a pessoa. O
            SprintFlow monta o e-mail e o n8n envia pelo SMTP da HubVision. Só avisos das últimas 24 h.
          </p>
        </div>
        {settings && (
          <div className="flex items-center gap-2">
            <Switch
              id="notification-email-enabled"
              checked={settings.email_enabled}
              disabled={toggle.isPending}
              onCheckedChange={(v) => toggle.mutate(v)}
            />
            <Label htmlFor="notification-email-enabled" className="text-sm">
              {settings.email_enabled ? "Ligado" : "Desligado"}
            </Label>
          </div>
        )}
      </div>

      {settingsMissing ? (
        <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm">
          Falta aplicar as migrations <code>20261205000000_email_avisos.sql</code> e{" "}
          <code>20261206000000_email_avisos_n8n.sql</code> no Supabase.
        </p>
      ) : functionMissing ? (
        <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm">
          A função <code>notifications-email</code> ainda não foi publicada no Supabase (ou não respondeu).
        </p>
      ) : null}

      {settings && (
        <div className="grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="notification-webhook-url">Webhook do n8n</Label>
            <Input
              id="notification-webhook-url"
              placeholder="https://…/webhook/sprintflow-avisos-email"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="notification-webhook-secret">Segredo do webhook</Label>
            <div className="relative">
              <Input
                id="notification-webhook-secret"
                type={showSecret ? "text" : "password"}
                autoComplete="off"
                className="pr-9"
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={showSecret ? "Esconder segredo" : "Mostrar segredo"}
              >
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <Button disabled={!webhookDirty || saveWebhook.isPending} onClick={() => saveWebhook.mutate()}>
            {saveWebhook.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={test.isPending || functionMissing || !hasWebhook || webhookDirty}
          onClick={() => test.mutate()}
        >
          <Send className="mr-2 h-4 w-4" /> {test.isPending ? "Enviando..." : "Enviar e-mail de teste para mim"}
        </Button>
        <span className="text-xs text-muted-foreground">
          {!hasWebhook
            ? "Configure e salve o webhook para testar."
            : webhookDirty
              ? "Salve o webhook antes de testar."
              : settings && !settings.email_enabled
                ? "Teste primeiro; ligue só depois que o e-mail chegar."
                : null}
        </span>
      </div>

      {log.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[13px] font-medium text-muted-foreground">Últimos envios</p>
          <ul className="divide-y rounded-md border text-sm">
            {log.map((r, i) => {
              const s = statusLabel[r.status] ?? { label: r.status, className: "bg-muted text-muted-foreground" };
              return (
                <li key={`${r.created_at}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", s.className)}>{s.label}</span>
                  <span className="min-w-0 flex-1 truncate">{r.recipient_email}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(r.created_at).toLocaleString("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  {r.error_message && <span className="w-full text-xs text-destructive">{r.error_message}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
