import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/errors";
import { sendNoticeTest, updateNotificationSettings, type NotificationSettings } from "@/lib/notification-email";
import { AdvancedFields, DispatchDialog } from "./DispatchDialog";

/** Configuração do e-mail dos avisos do sino: teste e conexão com o n8n. Monte só quando abrir. */
export function NotificationEmailDialog({ settings, onClose }: { settings: NotificationSettings; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState(settings.webhook_url ?? "");
  const [secret, setSecret] = useState(settings.webhook_secret ?? "");
  const dirty = url.trim() !== (settings.webhook_url ?? "") || secret.trim() !== (settings.webhook_secret ?? "");

  const save = useMutation({
    mutationFn: async () => {
      const value = url.trim();
      if (value && !/^https?:\/\/\S+$/i.test(value)) throw new Error("O webhook precisa começar com http:// ou https://");
      if (!value && settings.email_enabled) throw new Error("O envio está ligado: informe o webhook do n8n.");
      await updateNotificationSettings({ webhook_url: value || null, webhook_secret: secret.trim() || null });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notification-settings"] });
      toast.success("Configuração salva");
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  const test = useMutation({
    mutationFn: sendNoticeTest,
    onSuccess: (r) => toast.success(`E-mail de teste enviado para ${r.to}. Confira também o spam.`),
    onError: (e) => notifyError(e, "Não foi possível mandar o e-mail de teste."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["report-runs"] }),
  });

  return (
    <DispatchDialog
      open
      onOpenChange={(v) => !v && !save.isPending && onClose()}
      title="E-mail dos avisos"
      description="Cada aviso do sino também vai por e-mail para a pessoa, na hora: tarefa nova, impedimento, teste."
      footer={
        <>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => test.mutate()}
            disabled={test.isPending || dirty || !settings.webhook_url}
            title={dirty ? "Salve as alterações antes de testar" : undefined}
          >
            {test.isPending ? "Enviando..." : "Enviar teste para mim"}
          </Button>
          <Button size="sm" className="ml-auto" onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
            {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </>
      }
    >
      <AdvancedFields
        id="notices"
        defaultOpen={!settings.webhook_url}
        url={url}
        onUrlChange={setUrl}
        secret={secret}
        onSecretChange={setSecret}
      />
    </DispatchDialog>
  );
}
