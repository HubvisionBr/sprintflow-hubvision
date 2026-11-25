import { MessageCircle, MessageSquareText, Users } from "lucide-react";
import type { ReportType } from "@/lib/team-reports";

/** Ícone de cada disparo: o mesmo no resumo do topo e no cartão. */
export const reportIcon: Record<ReportType, typeof Users> = {
  daily: MessageCircle,
  weekly: Users,
  custom: MessageSquareText,
};

/** Id do cartão de cada disparo, para o resumo rolar até ele. */
export const dispatchAnchor = (type: string) => `disparo-${type}`;
