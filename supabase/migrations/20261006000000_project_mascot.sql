-- Mascote escolhido para o projeto: posição do personagem na lista de mascotes.
-- NULL = ainda não escolhido (o app distribui um pela ordem de criação).
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS mascot smallint CHECK (mascot IS NULL OR mascot >= 0);
