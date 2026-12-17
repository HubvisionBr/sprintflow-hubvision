import type { Profile } from "@/hooks/useProfiles";
import type { CapacityAdjustment, Planning, PlanningDraft } from "@/lib/planning";
import type { WorkCapacity } from "@/lib/work-capacity";

export type PlanningProject = { id: string; name: string; project_type: string | null; status: string | null };

/** Tudo que as etapas do planning precisam (carregado uma vez na página). */
export type PlanningData = {
  planning: Planning;
  drafts: PlanningDraft[];
  projects: PlanningProject[];
  projectName: Map<string, string>;
  /** Projetos onde dá para planejar: ativos e que não são diário de atividades. */
  plannableProjects: PlanningProject[];
  membersByProject: Map<string, Set<string>>;
  profileIndex: Map<string, Profile>;
  /** Quem participa do planning; null = ninguém escolheu ainda e vale o time todo. */
  participants: Set<string> | null;
  /** Quem pode receber atividade: os participantes (ou todas as pessoas ativas), por nome. */
  people: Profile[];
  capacities: Map<string, WorkCapacity>;
  adjustments: CapacityAdjustment[];
};
