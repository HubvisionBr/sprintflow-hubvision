import { Ban, CheckCircle2, Circle, FlaskConical, PlayCircle, RotateCcw, type LucideIcon } from "lucide-react";
import type { Bucket } from "@/lib/manager";

type Meta = { label: string; one: string; icon: LucideIcon; text: string; soft: string; active: string; bar: string };

/** Nome, ícone e cor de cada situação na tela do Gestor (mesmas cores dos selos de status). */
export const BUCKET_META: Record<Bucket, Meta> = {
  backlog: {
    label: "A fazer",
    one: "A fazer",
    icon: Circle,
    text: "text-muted-foreground",
    soft: "bg-secondary text-muted-foreground",
    active: "border-foreground/40 ring-foreground/15",
    bar: "bg-muted-foreground/35",
  },
  in_progress: {
    label: "Fazendo",
    one: "Fazendo",
    icon: PlayCircle,
    text: "text-info",
    soft: "bg-info/10 text-info",
    active: "border-info ring-info/20",
    bar: "bg-info",
  },
  testing: {
    label: "Testando",
    one: "Testando",
    icon: FlaskConical,
    text: "text-warning",
    soft: "bg-warning/15 text-warning",
    active: "border-warning ring-warning/20",
    bar: "bg-warning",
  },
  blocked: {
    label: "Impedidas",
    one: "Impedida",
    icon: Ban,
    text: "text-destructive",
    soft: "bg-destructive/10 text-destructive",
    active: "border-destructive ring-destructive/20",
    bar: "bg-destructive/60",
  },
  rejected: {
    label: "Reprovadas",
    one: "Reprovada",
    icon: RotateCcw,
    text: "text-destructive",
    soft: "bg-destructive/10 text-destructive",
    active: "border-destructive ring-destructive/20",
    bar: "bg-destructive",
  },
  done: {
    label: "Concluídas",
    one: "Concluída",
    icon: CheckCircle2,
    text: "text-success",
    soft: "bg-success/15 text-success",
    active: "border-success ring-success/20",
    bar: "bg-success",
  },
};
