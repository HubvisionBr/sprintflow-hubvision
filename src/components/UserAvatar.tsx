import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { profileInitials, profileLabel, type Profile } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";

/**
 * Foto da pessoa, ou as iniciais do apelido/e-mail enquanto não houver foto (ou se ela não
 * carregar). O tamanho vem de `className` (padrão 28px).
 */
export function UserAvatar({
  profile,
  className,
  title,
}: {
  profile: Pick<Profile, "email" | "display_name" | "avatar_url"> | null | undefined;
  className?: string;
  title?: string;
}) {
  const label = profileLabel(profile, "");
  return (
    <Avatar className={cn("h-7 w-7 text-xs", className)} title={title ?? (label || undefined)}>
      {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt={label} className="object-cover" />}
      <AvatarFallback className="bg-secondary font-semibold text-foreground">
        {profileInitials(label)}
      </AvatarFallback>
    </Avatar>
  );
}
