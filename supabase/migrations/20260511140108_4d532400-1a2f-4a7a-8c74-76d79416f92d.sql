-- Primeiro, removemos a constraint antiga se ela existir (geralmente nomeada automaticamente ou por nós)
-- Se não soubermos o nome exato, podemos tentar dropar por padrão
ALTER TABLE public.roadmap_items DROP CONSTRAINT IF EXISTS roadmap_items_status_check;

-- Adicionamos a nova constraint com todos os estados necessários
ALTER TABLE public.roadmap_items ADD CONSTRAINT roadmap_items_status_check 
CHECK (status IN ('backlog', 'in_progress', 'testing', 'done'));