import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, PlugZap, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { notifyError } from "@/lib/errors";
import { AI_PROVIDERS, fetchAiSettings, saveAiKey, saveAiSettings, testAiConnection, type AiProvider } from "@/lib/recording";
import { cn } from "@/lib/utils";

/**
 * Configuração da IA de transcrição (só Admin): fornecedor, modelo, chave (guardada no cofre
 * do Supabase; a tela só mostra o final) e liga/desliga. Começa desligada.
 */
export function AiSettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const queryClient = useQueryClient();
  const { data: settings, isError } = useQuery({
    queryKey: ["ai-settings"],
    queryFn: fetchAiSettings,
    enabled: open,
    meta: { silent: true },
    retry: false,
  });

  const [provider, setProvider] = useState<AiProvider>("openai");
  const [model, setModel] = useState("whisper-1");
  const [baseUrl, setBaseUrl] = useState("");
  const [key, setKey] = useState("");

  useEffect(() => {
    if (!open || !settings) return;
    setProvider(settings.transcribe_provider as AiProvider);
    setModel(settings.transcribe_model);
    setBaseUrl(settings.transcribe_base_url ?? "");
    setKey("");
  }, [open, settings]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["ai-settings"] });
  const info = AI_PROVIDERS.find((p) => p.value === provider)!;
  const changed =
    !!settings &&
    (provider !== settings.transcribe_provider ||
      model.trim() !== settings.transcribe_model ||
      (baseUrl.trim() || null) !== (settings.transcribe_base_url ?? null));
  const baseUrlInvalid = provider === "openai_compatible" && !/^https:\/\/\S+$/i.test(baseUrl.trim());

  const save = useMutation({
    mutationFn: () =>
      saveAiSettings({
        transcribe_provider: provider,
        transcribe_model: model.trim(),
        transcribe_base_url: provider === "openai_compatible" ? baseUrl.trim() : null,
      }),
    onSuccess: () => {
      refresh();
      toast.success("Configuração salva.");
    },
    onError: (e) => notifyError(e),
  });
  const saveKey = useMutation({
    mutationFn: (k: string) => saveAiKey(k),
    onSuccess: (hint) => {
      refresh();
      setKey("");
      toast.success(hint ? "Chave guardada no cofre." : "Chave removida.");
    },
    onError: (e) => notifyError(e),
  });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => saveAiSettings({ enabled }),
    onSuccess: (_r, enabled) => {
      refresh();
      toast.success(enabled ? "IA ligada: os pedaços na fila começam a ser transcritos." : "IA desligada.");
    },
    onError: (e) => notifyError(e),
  });
  const test = useMutation({
    mutationFn: testAiConnection,
    onSuccess: () => toast.success("Conexão com a IA funcionando."),
    onError: (e) => notifyError(e, "A IA não respondeu."),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" /> Configuração da IA
          </DialogTitle>
          <DialogDescription>
            Usada para transcrever a gravação da reunião. A chave fica guardada no cofre do Supabase e não aparece mais na tela.
          </DialogDescription>
        </DialogHeader>

        {isError ? (
          <p className="text-sm text-destructive">
            Não foi possível carregar. Confira se a migration <code>20261214000000_planning_gravacao.sql</code> foi aplicada.
          </p>
        ) : !settings ? (
          <p className="text-sm text-muted-foreground">Carregando...</p>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
              <div>
                <p className="text-sm font-medium">Transcrição com IA</p>
                <p className="text-xs text-muted-foreground">
                  {settings.enabled ? "Ligada: a fila é transcrita a cada minuto." : settings.key_hint ? "Desligada." : "Salve a chave para poder ligar."}
                </p>
              </div>
              <Switch
                checked={settings.enabled}
                disabled={(!settings.key_hint && !settings.enabled) || toggle.isPending}
                onCheckedChange={(v) => toggle.mutate(v)}
                aria-label="Ligar a transcrição com IA"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Fornecedor</Label>
                <Select
                  value={provider}
                  onValueChange={(v) => {
                    const p = v as AiProvider;
                    setProvider(p);
                    setModel(AI_PROVIDERS.find((x) => x.value === p)!.models[0].id);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AI_PROVIDERS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ai-model">Modelo</Label>
                <Input id="ai-model" value={model} onChange={(e) => setModel(e.target.value)} />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {info.models.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModel(m.id)}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-xs transition-colors",
                    model === m.id ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:border-primary/50"
                  )}
                  title={m.hint}
                >
                  {m.id} <span className="opacity-70">· {m.hint}</span>
                </button>
              ))}
            </div>

            {provider === "openai_compatible" && (
              <div className="space-y-1.5">
                <Label htmlFor="ai-base-url">Endereço da API</Label>
                <Input id="ai-base-url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.groq.com/openai/v1" />
                {baseUrlInvalid && <p className="text-xs text-destructive">Use um endereço que começa com https://</p>}
              </div>
            )}
            {provider === "google" && (
              <p className="text-xs text-muted-foreground">O Gemini devolve o texto com o horário aproximado de cada fala.</p>
            )}

            <div className="flex justify-end">
              <Button variant="outline" size="sm" disabled={!changed || !model.trim() || baseUrlInvalid || save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? "Salvando..." : "Salvar fornecedor e modelo"}
              </Button>
            </div>

            <div className="space-y-1.5 border-t pt-4">
              <Label htmlFor="ai-key" className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5" /> Chave da API
              </Label>
              <div className="flex gap-2">
                <Input
                  id="ai-key"
                  type="password"
                  autoComplete="off"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder={settings.key_hint ? `Guardada: ${settings.key_hint}` : "Cole a chave aqui"}
                />
                <Button onClick={() => saveKey.mutate(key)} disabled={key.trim().length < 8 || saveKey.isPending}>
                  Salvar
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{settings.key_hint ? `Chave atual: ${settings.key_hint}` : "Nenhuma chave guardada."}</span>
                {settings.key_hint && (
                  <button type="button" className="text-destructive hover:underline" onClick={() => saveKey.mutate("")} disabled={saveKey.isPending}>
                    Remover chave
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="outline" onClick={() => test.mutate()} disabled={!settings?.key_hint || test.isPending}>
            <PlugZap className="mr-1.5 h-4 w-4" /> {test.isPending ? "Testando..." : "Testar conexão"}
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
