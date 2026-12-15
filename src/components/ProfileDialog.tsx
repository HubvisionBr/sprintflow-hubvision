import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useProfileIndex } from "@/hooks/useProfiles";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { notifyError } from "@/lib/errors";

const NICKNAME_MAX = 40;
const AVATAR_SIZE = 256;
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

/** Corta no centro e reduz para um quadrado de 256px em WebP: a foto fica leve para todo mundo. */
async function toSquareWebp(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Não foi possível ler essa imagem."));
      el.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Seu navegador não conseguiu processar a imagem.");
    ctx.drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      AVATAR_SIZE,
      AVATAR_SIZE
    );
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao converter a imagem."))), "image/webp", 0.9)
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** "Meu perfil": apelido, foto e se recebe reações. Cada pessoa só altera o próprio. */
export function ProfileDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = useAuth();
  const me = useProfileIndex().get(user?.id ?? "");
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [nickname, setNickname] = useState("");
  const [reactions, setReactions] = useState(true);
  // undefined = mantém a foto atual; null = remover; Blob = foto nova.
  const [newPhoto, setNewPhoto] = useState<Blob | null | undefined>(undefined);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNickname(me?.display_name ?? "");
    setReactions(me?.reactions_enabled ?? true);
    setNewPhoto(undefined);
    setPreview(null);
  }, [open, me?.display_name, me?.reactions_enabled]);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Escolha um arquivo de imagem.");
    if (file.size > MAX_SOURCE_BYTES) return toast.error("Imagem muito grande (máximo 15 MB).");
    try {
      const blob = await toSquareWebp(file);
      setNewPhoto(blob);
      setPreview(URL.createObjectURL(blob));
    } catch (e) {
      notifyError(e, "Não foi possível usar essa imagem.");
    }
  };

  const shownAvatar = newPhoto === null ? null : preview ?? me?.avatar_url ?? null;
  const trimmed = nickname.trim();
  // Antes da migration das reações a coluna não existe: a opção não aparece nem é gravada.
  const hasReactions = me?.reactions_enabled !== undefined;
  const reactionsChanged = hasReactions && reactions !== me?.reactions_enabled;
  const dirty = trimmed !== (me?.display_name ?? "") || newPhoto !== undefined || reactionsChanged;

  const save = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sua sessão expirou. Entre novamente.");
      if (trimmed.length > NICKNAME_MAX) throw new Error(`O apelido pode ter no máximo ${NICKNAME_MAX} caracteres.`);

      let avatarUrl = me?.avatar_url ?? null;
      let keepPath: string | null = null;
      if (newPhoto instanceof Blob) {
        const path = `${user.id}/avatar-${Date.now()}.webp`;
        const { error: upErr } = await supabase.storage
          .from("avatars")
          .upload(path, newPhoto, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
        if (upErr) throw upErr;
        avatarUrl = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
        keepPath = path;
      } else if (newPhoto === null) {
        avatarUrl = null;
      }

      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: trimmed || null,
          avatar_url: avatarUrl,
          ...(reactionsChanged ? { reactions_enabled: reactions } : {}),
        })
        .eq("id", user.id);
      if (error) throw error;

      // Limpa as fotos antigas da pasta (só depois de gravar a nova, para nunca ficar sem).
      if (newPhoto !== undefined) {
        const { data: files } = await supabase.storage.from("avatars").list(user.id);
        const old = (files ?? []).map((f) => `${user.id}/${f.name}`).filter((p) => p !== keepPath);
        if (old.length) await supabase.storage.from("avatars").remove(old);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profiles"] });
      queryClient.invalidateQueries({ queryKey: ["search-profiles"] });
      queryClient.invalidateQueries({ queryKey: ["reactions"] });
      toast.success("Perfil atualizado");
      onOpenChange(false);
    },
    onError: (e) => notifyError(e, "Não foi possível salvar o perfil."),
  });

  const emailBase = user?.email?.split("@")[0] ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Meu perfil</DialogTitle>
          <DialogDescription>É assim que você aparece para o time e nos relatórios do WhatsApp.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-4">
          <UserAvatar
            profile={{ email: user?.email ?? null, display_name: trimmed || null, avatar_url: shownAvatar }}
            className="h-20 w-20 text-2xl"
          />
          <div className="flex flex-col items-start gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Camera className="mr-1.5 h-3.5 w-3.5" /> {shownAvatar ? "Trocar foto" : "Escolher foto"}
            </Button>
            {shownAvatar && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => {
                  setNewPhoto(null);
                  setPreview(null);
                }}
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remover foto
              </Button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="profile-nickname">Apelido</Label>
          <Input
            id="profile-nickname"
            value={nickname}
            maxLength={NICKNAME_MAX}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={emailBase || "Como você quer ser chamado"}
            autoComplete="nickname"
          />
          <p className="text-xs text-muted-foreground">
            {trimmed ? `${trimmed.length}/${NICKNAME_MAX}` : `Sem apelido, você aparece como ${user?.email ?? "seu e-mail"}.`}
          </p>
        </div>

        {hasReactions && (
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label htmlFor="profile-reactions">Receber reações do time</Label>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Emojis que os colegas mandam na Semana do time e aparecem na sua tela.
              </p>
            </div>
            <Switch id="profile-reactions" checked={reactions} onCheckedChange={setReactions} />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
            {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
