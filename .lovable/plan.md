
# Reformulação da tela /roadmap

Transformar a tela de Kanban simplificado em um painel de roadmap e performance com contexto histórico, métricas e visão temporal do projeto.

## Nova estrutura da página (topo → base)

1. **Header + breadcrumb** — "Projetos / [Nome] / Roadmap" com botão de voltar (padrão já usado em /sprints).
2. **KPIs gerais do projeto** — cartões compactos: total de sprints, tarefas concluídas, tempo médio de sprint, taxa de conclusão média, e um **Health Score** (verde/amarelo/vermelho) baseado nas últimas 3 sprints.
3. **Timeline de sprints** — linha horizontal (vertical em mobile) com marcos clicáveis em ordem cronológica. Ícones distintos para sprint vs marco de projeto. Clique abre drawer lateral com resumo da sprint.
4. **Velocity Chart** — gráfico de barras (tarefas concluídas por sprint) com linha de média móvel e tooltip com detalhes.
5. **Retrospectiva automática da última sprint** — card destaque com: taxa de conclusão, comparação vs média histórica, distribuição por tipo (FE/BE/DB/N8N), distribuição por prioridade, estimado vs realizado, e uma frase de insight dinâmica em tom construtivo.
6. **Histórico de tarefas concluídas** — lista com filtros (tipo, prioridade, período, sprint), busca por título, altura fixa e scroll interno com paginação. Sem scroll de página.
7. **Backlog do projeto + Próximos marcos** — lado a lado. Backlog com empty state explicativo e CTA. Próximos marcos como cards estratégicos (épicos/features futuras).

## Componentização

Componentes novos em `src/components/roadmap/`:
- `ProjectKpis.tsx` — bloco de KPIs + health score
- `SprintTimeline.tsx` — timeline horizontal com drawer de detalhe
- `VelocityChart.tsx` — gráfico usando `recharts` (barras + média móvel)
- `SprintRetrospective.tsx` — card de retrospectiva da última sprint
- `CompletedTasksArchive.tsx` — histórico com filtros/busca/scroll interno
- `ProjectBacklog.tsx` — backlog estratégico com empty state
- `UpcomingMilestones.tsx` — próximos marcos

Reescrita completa de `src/pages/Roadmap.tsx` para orquestrar essas seções. Usa `AppLayout` (sem `fullHeight` — a página pode ter scroll natural, mas o **histórico** e a timeline têm containers com altura fixa e scroll interno).

## Detalhes técnicos

- **Cálculos de métricas**: derivados no cliente a partir das queries existentes (`sprints`, `roadmap_items`). Não precisa de migração de banco.
- **Health score**: fórmula simples — média ponderada de (taxa de conclusão das últimas 3 sprints) + (tendência: acelerando/estável/desacelerando). Faixas: ≥80% verde, 60-79% amarelo, <60% vermelho.
- **Velocity**: contagem de `roadmap_items` com `status='done'` agrupados por `sprint_id`, ordenados por `start_date` da sprint. Média móvel de janela 3.
- **Insight dinâmico**: função pura que recebe métricas da sprint e retorna string. Regras: conclusão ≥90% → "sólida"; muitas adiadas (>25% não-concluídas) → "revisar escopo"; estouro estimado vs real >15% → "calibrar estimativas por tipo dominante".
- **Filtros do histórico**: estado local + `useMemo` sobre `roadmap_items` já em cache.
- **Paginação**: mesma estratégia do sprint-board — `limit` incremental + botão "Carregar mais". Container com `h-[60vh]` + `overflow-y-auto` + header sticky.
- **Timeline**: layout flex horizontal com `overflow-x-auto snap-x` em desktop; empilha vertical em mobile (`md:` breakpoints).
- **Drawer da sprint**: componente `Sheet` do shadcn (side=right).
- **Gráfico**: `recharts` já está no projeto — usar `BarChart` + `Line` combinado ou `ComposedChart`. Cores via `hsl(var(--primary))` e tokens semânticos.
- **Paleta de gráficos**: reutilizar `priorityColors` e `taskTypeColors` do `src/lib/task-constants.tsx` para pizza/barras de distribuição.
- **Escopo de "Próximos marcos"**: como não existe tabela dedicada, começar renderizando **sprints futuras** (start_date > hoje ou status='planned') como marcos. Backlog usa `roadmap_items` com `sprint_id IS NULL`.

## Fora de escopo (deixar para depois)

- Criação/edição de "épicos" como entidade separada — o backlog do projeto continua usando `roadmap_items`, apenas com apresentação visual diferenciada (cards maiores, ícone de épico).
- Marcos de projeto customizados ("Lançamento v1") como entidade — na primeira versão, aparecem como sprints concluídas na timeline. Nova tabela `project_milestones` pode vir em iteração seguinte se você quiser.
- Persistência do "tempo real registrado" por tarefa — o campo `estimated_hours` já existe, mas não há campo de "horas gastas". Se quiser a métrica estimado vs real, preciso adicionar `actual_hours` em `roadmap_items` (migração pequena). **Confirma se quer isso agora?** Sem esse campo, a retrospectiva mostra só o estimado agregado, sem comparação.

## Confirmação antes de implementar

1. **Adiciono agora o campo `actual_hours`** em `roadmap_items` para viabilizar o "Estimado vs Real"? (Sim = migração + input no modal de detalhe.)
2. **Marcos de projeto customizados** ficam de fora dessa entrega e a timeline mostra só sprints? (Recomendado — evita inchar o escopo.)
3. **Backlog estratégico**: manter usando `roadmap_items` com `sprint_id IS NULL` (apenas visual diferente), ou você quer uma tabela `project_epics` separada nessa entrega?
