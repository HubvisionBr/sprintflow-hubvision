# Jira, Azure DevOps (Boards) e YouTrack: inventario funcional para o SprintFlow

Contexto de relevancia: SprintFlow e uma ferramenta interna (React + Supabase) para um time de inovacao de 5 a 10 pessoas. Ja tem projetos, sprints com meta e datas, tarefas com status backlog/in_progress/testing/done, prioridade, dificuldade, tipo (BE/FE/DB/N8N), responsavel, uma dependencia por tarefa, horas estimadas e reais (concluir exige horas), comentarios, anexos, historico, velocidade/retro/saude, portfolio, metricas do time, relatorio por WhatsApp via n8n e um endpoint de IA que cria e atualiza tarefas. A coluna "Valor para o SprintFlow" de cada inferencia julga se o recurso vale para um time desse tamanho.

Pesquisa feita em 2026-11-25. Os fatos sao de docs oficiais quando possivel. Varias paginas de workflow e time tracking da Atlassian que aparecem nas buscas sao de Server/Data Center, e isso esta marcado onde importa.

## 1. Hierarquia de itens, tipos e links (incluindo rastreabilidade requisito, teste e commit)

### Takeaway
O Azure Boards tem o modelo mais formal: tipos agrupados em categorias (Epic e Feature em portfolio, Requirement para PBI ou User Story, Task para sprint), um pai por item e links tipados com topologia (arvore, rede, dependencia) que o sistema faz respeitar, inclusive bloqueando ciclos. A rastreabilidade ponta a ponta vem de links "externos" para branch, commit, PR, build e release, e de "Tested By/Tests" para casos de teste. Para o SprintFlow, o que vale copiar sao as regras (um pai so, sem ciclos em dependencias, links com direcao e nome inverso), nao a variedade de tipos.

### Cited Findings
- No Scrum do Azure, os niveis de backlog sao Backlog items, Features e Epics, e o tipo padrao de requisito e Product Backlog Item. Cada tipo pertence a uma categoria: Epic e Feature controlam os backlogs e boards de portfolio, Requirement (PBIs) controla o product backlog e o sprint backlog, e Task controla o sprint backlog e o taskboard. — [Azure Boards backlogs overview](https://learn.microsoft.com/en-us/azure/devops/boards/backlogs/backlogs-overview); [Define features and epics](https://learn.microsoft.com/en-us/azure/devops/boards/backlogs/define-features-epics)
- O processo Agile do Azure usa os estados New, Active, Resolved, Closed e Removed. O estado de workflow decide se o item aparece num backlog ou board (categorias de estado). — [Azure Boards backlogs overview](https://learn.microsoft.com/en-us/azure/devops/boards/backlogs/backlogs-overview)
- Os links de trabalho do Azure definem rotulos, topologia e restricoes. Parent/Child usa topologia de arvore e impede referencias circulares, e cada item tem um so pai (com quantos filhos quiser). O link Related e de rede, sem direcao e com poucas restricoes. Successor/Predecessor e de dependencia: "Predecessor" e o item que precisa terminar antes, e tentar criar um ciclo da erro. Duplicate/Duplicate Of e de arvore e aceita um so Duplicate por item. Tested By/Tests liga casos de teste a bugs, user stories e PBIs. Affects/Affected by existe so no CMMI. — [Link Types Reference (Microsoft Learn)](https://learn.microsoft.com/en-us/azure/devops/boards/queries/link-type-reference)
- Os atributos de link expostos pela API sao `acyclic`, `directional`, `singleTarget`, `topology` (dependency/network/tree), `oppositeEndReferenceName` e `remote`. — [Link Types Reference](https://learn.microsoft.com/en-us/azure/devops/boards/queries/link-type-reference)
- Links externos e do GitHub ligam o work item a Branch, Commit (ou "Fixed in Commit"), Pull Request, Build ("Found in build", "Integrated in build"), "Integrated in release environment" (criado sozinho quando a release reporta o deploy), Test Result, Wiki, alerta de Advanced Security e, no GitHub, a Commit, Issue e Pull Request. Contadores como Related Link Count, Hyperlink Count e External Link Count sao campos do item. — [Link Types Reference](https://learn.microsoft.com/en-us/azure/devops/boards/queries/link-type-reference)
- Jira (sprint): antes de concluir um sprint, todas as subtarefas precisam estar Done. Um pai que nao esta Done vai para um sprint futuro ou para o backlog. — [Complete a sprint (Atlassian)](https://support.atlassian.com/jira-software-cloud/docs/complete-a-sprint/)
- Jira com Rovo: "Create child work items" sugere filhos a partir do pai, e aceitar a sugestao cria os itens ja ligados ao pai. "Link similar work items" sugere itens parecidos para ligar, e ha deteccao de duplicatas na criacao. — [Rovo AI features in Jira](https://support.atlassian.com/organization-administration/docs/atlassian-intelligence-features-in-jira-software)
- Jira Product Discovery (JPD): ideias recebem "insights" (evidencias como citacoes de clientes, tickets de suporte e analytics), cada um com uma nota de impacto. As notas se somam num insight impact score usado para ordenar ideias. Impact e effort sao campos padrao, e da para escrever formulas proprias. Uma ideia "committed" se liga a tickets de entrega de qualquer tipo, com barra de progresso por contagem de itens ou story points. Exemplos de estagios: Parking Lot, Discovery, Impact, Ready for Delivery e Delivery. — [JPD insights overview](https://www.atlassian.com/software/jira/product-discovery/guides/insights/overview); [JPD delivery overview](https://www.atlassian.com/software/jira/product-discovery/guides/delivery/overview); [JPD features](https://www.atlassian.com/software/jira/product-discovery/features)
- Um usuario da comunidade relata que as formulas do JPD so leem alguns campos dos itens Jira adicionados como insights. — [Atlassian Community thread](https://community.atlassian.com/t5/Jira-Product-Discovery/Insight-fields-to-factor-into-idea-scoring-formulas/m-p/2310557)
- YouTrack: a visao em arvore do backlog do board mostra a hierarquia de subtarefas, e as swimlanes podem ser "baseadas em issues" (por exemplo, user stories ou features do sprint como raias). — [YouTrack agile board settings](https://www.jetbrains.com/help/youtrack/cloud/agile-board-settings.html)

### Inferences
- Valor ALTO: o SprintFlow ja tem "uma dependencia por tarefa". As regras do Azure sugerem duas melhorias baratas: (a) varias dependencias Predecessor/Successor com checagem de ciclo no backend, numa trigger ou funcao Supabase, e (b) mostrar o lado inverso ("bloqueia X") automaticamente. Pode ser uma tabela `task_links(from, to, type)` com `type` em {blocks, relates, duplicates}, e so `blocks` aciclico.
- Valor MEDIO: um nivel de agrupamento acima da tarefa (Epic ou "Entregavel" dentro do projeto) com barra de progresso por contagem ou horas, como na ligacao ideia-entrega do JPD. Isso daria visao de portfolio sem copiar a hierarquia de 4 niveis do Azure. Subtarefas formais parecem desnecessarias: a propria doc do Azure recomenda tarefas de um dia ou menos e "nao dividir tarefas em subtarefas".
- Valor MEDIO e ALTO para rastreabilidade: um campo de links externos tipados (PR, commit, deploy, workflow n8n) na tarefa traz o essencial do "Fixed in Commit / Pull Request" sem integrar Git de verdade. Se o time usa GitHub, um webhook que procura o ID da tarefa no titulo do PR basta.
- Valor BAIXO: links de teste (Tested By), links remotos entre organizacoes e tipos customizados de link.

### Gaps
- Nao conferi nesta sessao a pagina "How workflow category states are used" do Azure. Os nomes exatos das categorias (Proposed, In Progress, Resolved, Completed, Removed) vem de memoria e nao foram confirmados.
- Nao conferi a hierarquia atual do Jira Cloud (nivel Epic, "parent" unificado, niveis customizados no Premium) nem a lista padrao de tipos de link (blocks, clones, duplicates, relates) nas docs de 2025-2026.
- Tipos de link do YouTrack (subtask of, depends on, duplicates, relates) nao foram confirmados por fonte nesta sessao.

## 2. Backlog e sprint: ordenacao, planejamento, capacidade, meta, carry-over e mudanca de escopo

### Takeaway
Os tres seguem o mesmo ciclo (backlog ordenado, sprint com datas, fechamento com destino para o que ficou aberto), mas cada um decide "concluido" de um jeito: no Jira e a ultima coluna do board, no YouTrack a coluna mais a direita, no Azure a categoria de estado. A capacidade do Azure (horas por dia, por pessoa e por atividade, menos folgas, comparada com o Remaining Work) e o mecanismo mais util e simples de copiar. No Jira, a mudanca de escopo fica no relatorio de sprint como um asterisco nos itens adicionados depois do inicio.

### Cited Findings
- Fechar um sprint no Jira exige Jira Administrator ou a permissao Manage Sprints, e o recurso so existe em espacos company-managed. — [Complete a sprint](https://support.atlassian.com/jira-software-cloud/docs/complete-a-sprint/)
- No Jira, um item conta como concluido quando esta na ultima coluna do board. O resto e incompleto. No fechamento, o usuario escolhe um destino unico para os incompletos: o Backlog, um sprint futuro existente ou um sprint novo criado ali. Itens concluidos nao ganham data de fechamento, mas o historico de sprint do item mostra quando o sprint acabou. — [Complete a sprint](https://support.atlassian.com/jira-software-cloud/docs/complete-a-sprint/)
- Em sprints compartilhados entre boards, so os itens do board que fecha o sprint vao para o proximo sprint. Os de outros boards voltam ao Backlog. Se o filtro do board for complexo demais, o fechamento pode falhar. Sprints so existem em boards Scrum. — [Complete a sprint](https://support.atlassian.com/jira-software-cloud/docs/complete-a-sprint/)
- Relatorio de sprint do Jira: itens adicionados depois do inicio levam asterisco. Uma estimativa alterada durante o sprint aparece como "3 → 3.5". Estimativas de subtarefas ficam de fora (so contam as do pai). "To Do" equivale a coluna mais a esquerda e "Done" a mais a direita. — [Sprint report](https://support.atlassian.com/jira-software-cloud/docs/view-and-understand-the-sprint-report/)
- Capacidade no Azure: e definida por sprint, porque folgas e disponibilidade mudam. A unidade e horas (ou dias) por dia, por membro, e cada membro pode ter varias atividades (Development, Deployment...) com capacidade propria. Folgas sao individuais e do time, por intervalo de datas. As barras comparam o Remaining Work com a capacidade por pessoa e para o time, e mostram o Remaining Work somado de cada requisito. "Copy capacity from previous sprint" copia so a capacidade diaria e a atividade, nao as folgas. Quem esta em dois times reparte a capacidade (ex.: 3h/dia para cada um). Editar capacidade exige Project Admin ou Team Admin; usuarios Stakeholder nao veem. — [Set sprint capacity (Microsoft Learn, atualizado 2026)](https://learn.microsoft.com/en-us/azure/devops/boards/sprints/set-capacity)
- A doc do Azure diz que as folgas entram sozinhas no calculo de capacidade e no burndown do sprint. — [Set sprint capacity](https://learn.microsoft.com/en-us/azure/devops/boards/sprints/set-capacity)
- No board de sprint do YouTrack, o backlog e uma saved search (busca salva). O board pode permitir o mesmo card em varios sprints e pode ter uma query que filtra os cards. A coluna mais a esquerda e trabalho nao iniciado e a mais a direita e trabalho concluido. — [YouTrack agile board settings](https://www.jetbrains.com/help/youtrack/cloud/agile-board-settings.html)
- Os docs Rovo/marketing citam um agente "readiness checker" para preparar o planejamento e agentes para sugerir a composicao do sprint e apontar conflitos de capacidade. Isso vem de material de treinamento e marketing, nao de doc de recurso. — [Rovo for product owners: break down work](https://community.atlassian.com/learning/course/rovo-for-product-owners/lesson/break-down-work-with-rovo); [Atlassian AI planning guide](https://www.atlassian.com/collections/teamwork/guides/ai-planning)

### Inferences
- Valor ALTO: capacidade simples por sprint. A tabela `sprint_capacity(sprint_id, user_id, hours_per_day, days_off[])` e o calculo `capacidade = horas_dia × dias_uteis_sem_folga` contra a soma das horas estimadas abertas da pessoa no sprint. Isso cobre 90% do valor do Azure. O botao "copiar do sprint anterior" (sem as folgas) e um detalhe barato que ajuda.
- Valor ALTO: um fluxo explicito de "Encerrar sprint" com destino para o que ficou aberto (backlog, proximo sprint ou sprint novo), gravando quantas vezes cada tarefa foi carregada (`carry_over_count`). Esse contador alimenta a retro e a saude do sprint. O SprintFlow ja tem retro e saude, entao basta persistir o evento.
- Valor ALTO: registrar mudanca de escopo, ou seja, gravar `added_after_start` quando uma tarefa entra num sprint ativo e anotar mudancas de estimativa (de → para). E o mesmo dado do asterisco e do "3 → 3.5" do Jira, e o historico de atividade do SprintFlow provavelmente ja tem a base.
- Valor MEDIO: definir "concluido" por categoria de status, e nao por coluna, evita a fragilidade do Jira (depende da ordem das colunas). Como o SprintFlow tem status fixos, `done` ja e a fonte.
- Valor BAIXO: sprints compartilhados entre boards e capacidade por atividade. O campo tipo BE/FE/DB/N8N poderia servir de "atividade", mas isso so compensa se houver especializacao forte.

### Gaps
- A pagina de meta de sprint (sprint goal) do Jira Cloud nao foi lida. Nao confirmei se a meta e um campo de texto simples ou se ha "sprint goals" multiplos/estruturados (ha relatos de mudancas em 2024-2025).
- O comportamento do Azure com itens nao concluidos no fim da iteracao (nao existe "complete sprint", e o usuario move para a proxima iteracao manualmente ou com a acao "move to iteration") nao foi verificado por fonte nesta sessao.
- No YouTrack, a opcao de mover issues nao resolvidas para o proximo sprint automaticamente (Board Behavior / sprint settings) nao foi confirmada. A pagina lida nao cobre isso.
- Capacidade no Jira (Advanced Planning/Plans, "team capacity" em story points ou horas) nao foi pesquisada.
- A ordenacao do backlog (rank no Jira, backlog priority no Azure) nao foi verificada por fonte.

## 3. Workflows: status, transicoes, condicoes, validadores, post-functions, WIP e scripts do YouTrack

### Takeaway
O Jira separa transicao em quatro partes: condicoes (quem ve o botao), validadores (checam a entrada, inclusive dados da tela de transicao), post-functions (efeitos depois) e propriedades. O Azure faz algo parecido com "rules" declarativas por tipo e estado (ex.: "quando muda de New para Active, tornar obrigatorio X"), com no maximo 10 acoes por regra. O YouTrack trata tudo como JavaScript: regras on-change com `guard` e `action`, regras agendadas e sob demanda, e state-machines para os valores de um campo. O SprintFlow ja aplica uma regra do tipo validador (done exige horas). Generalizar isso num pequeno conjunto de regras declarativas por transicao e o que compensa.

### Cited Findings
- Jira, condicoes: decidem se o usuario pode executar a transicao. Se falham, o botao nao aparece. Podem ser agrupadas e aninhadas com logica All/Any. — [Advanced workflow configuration (Jira Server/DC docs)](https://confluence.atlassian.com/display/ADMINJIRASERVER/Advanced+workflow+configuration)
- Jira, validadores: checam a entrada antes da transicao, e podem ler dados digitados na tela da transicao, o que condicoes nao fazem. Se um validador falha, o item nao vai para o status de destino e as post-functions nao rodam. — [Advanced workflow configuration](https://confluence.atlassian.com/display/ADMINJIRASERVER/Advanced+workflow+configuration)
- Jira, post-functions: rodam depois da transicao. As essenciais (gravar o status de destino, disparar o evento para listeners) nao podem ser removidas nem reordenadas, e as opcionais entram entre elas. Propriedades sao pares chave-valor da transicao. As listas variam entre versoes. — [Advanced workflow configuration](https://confluence.atlassian.com/display/ADMINJIRASERVER/Advanced+workflow+configuration)
- Azure, rules (modelo Inheritance): regras por tipo de item ligadas a mudancas de estado. Exemplo oficial: "When a work item state changes from New to Active → Make required Approved By". Outro exemplo: tornar Remaining Work obrigatorio quando State vira Active. Cada regra aceita 1 ou 2 condicoes e ate 10 acoes, entre elas definir valor, tornar obrigatorio, tornar somente-leitura e restringir transicoes conforme o estado. — [Apply rules to workflow states](https://learn.microsoft.com/en-us/azure/devops/organizations/settings/work/apply-rules-to-workflow-states); [Rule samples](https://learn.microsoft.com/en-us/azure/devops/organizations/settings/work/rule-samples); [Rule reference](https://learn.microsoft.com/en-us/azure/devops/organizations/settings/work/rule-reference)
- YouTrack, tipos de regra: on-change (roda quando uma mudanca e aplicada ao issue), on-schedule e on-demand (atualizam issues num horario ou via comando) e state-machine (gerencia transicoes entre valores de um campo customizado). Cada regra tem `guard(ctx)`, que precisa retornar verdadeiro, e `action(ctx)`, que aplica a mudanca, alem de `requirements`, que declara campos, tipos de link, projetos e saved searches necessarios, com alias, nome, tipo e valores (ex.: `State.fieldType` com o valor `Backlog`). — [YouTrack workflow quick start (JS)](https://www.jetbrains.com/help/youtrack/devportal/Quick-Start-Guide-Workflows-JS.html)
- Exemplo do guia do YouTrack: quando State muda para Fixed, Phase vira Testing. Para In Progress ou Reopened, Development. Para Verified, Ready. Quando Fix version vira Backlog, Phase e limpo. Ha tambem o "Workflow Constructor", para montar workflows sem programar. — [YouTrack workflow quick start (JS)](https://www.jetbrains.com/help/youtrack/devportal/Quick-Start-Guide-Workflows-JS.html)
- WIP no YouTrack: cada coluna aceita WIP minimo e maximo. Passar de qualquer um mostra um aviso no titulo da coluna e deixa vermelha a barra de progresso do sprint (aviso, nao bloqueio). As colunas sao valores do campo State ou de um enum de valor unico. — [YouTrack agile board settings](https://www.jetbrains.com/help/youtrack/cloud/agile-board-settings.html)

### Inferences
- Valor ALTO: um motor minimo de "regras de transicao" em codigo, como tabela de configuracao ou funcao no Supabase. Exemplos: `in_progress` exige responsavel; `testing → done` exige horas reais (ja existe); `done` bloqueia se a dependencia nao estiver `done`; voltar de `done` grava motivo. E a mesma semantica de validador do Jira e do "make required" do Azure. Rodar no backend (RLS/trigger ou edge function) garante a regra tambem para o endpoint de IA e para o n8n.
- Valor MEDIO: WIP por coluna ou por pessoa como aviso visual, nos moldes do YouTrack, e nao bloqueio. Com 5 a 10 pessoas, "no maximo 2 in_progress por pessoa" costuma funcionar melhor que limite por coluna.
- Valor BAIXO: status customizados por projeto, condicoes All/Any aninhadas e scripts JS de usuario. Esse e o tipo de configurabilidade que gera a reclamacao de complexidade do Jira (secao 9). Manter os 4 status fixos e uma vantagem.

### Gaps
- O editor de workflow novo do Jira Cloud (2024-2025) e as "rules" (nome atual de condicoes/validadores/post-functions no Cloud) nao foram verificados: a URL da doc Cloud deu 404 e a busca trouxe sobretudo paginas de Server/DC.
- WIP limits no Jira (min/max por coluna, so destacam a coluna) e no Azure (WIP por coluna no Kanban board) nao foram confirmados por fonte nesta sessao.
- A pagina da API de state-machine do YouTrack (states, transitions, onEnter/onExit, por tipo de issue) deu 404, entao a estrutura exata nao foi confirmada.

## 4. Estimativa: story points vs. tempo, estimativa original/restante, worklogs

### Takeaway
O Jira tem o modelo de tempo mais detalhado: Original Estimate, Remaining Estimate e Time Spent, em que cada worklog desconta do restante, com opcoes de ajuste manual. O Azure usa Original Estimate, Remaining Work e Completed Work nas tasks, e a capacidade compara Remaining Work. O YouTrack deixa o board escolher o campo de estimativa (periodo, inteiro ou float), aceita uma estimativa original separada para medir desvio no burndown e trata o tempo gasto como work items com atributos customizaveis. O SprintFlow ja tem estimado e real. A lacuna e o "restante", que deixa o burndown confiavel no meio do sprint.

### Cited Findings
- Jira: Original Estimate e o tempo inicial previsto. No primeiro log de trabalho, o tempo gasto e subtraido da estimativa original e o resultado vira o Remaining Estimate. Os logs seguintes descontam do restante. Ao registrar, da para reduzir o restante por um valor, defini-lo direto ou aumenta-lo. Ao apagar um worklog, o sistema pergunta se ajusta o restante automaticamente (devolvendo o tempo) ou deixa como esta. — [Logging work on issues (Jira Server/DC docs)](https://confluence.atlassian.com/jirasoftware/logging-work-on-issues-1688902964.html)
- Jira: tempos aceitam os sufixos w, d, h e m, com conversao padrao 1w = 5d e 1d = 8h. Registrar trabalho exige a permissao Work on Issues, e editar ou apagar exige Edit/Delete Work Logs. Os relatorios de tempo comparam a estimativa original com a atual. No modo legado, a estimativa original so pode ser editada ate o primeiro log. — [Logging work on issues](https://confluence.atlassian.com/jirasoftware/logging-work-on-issues-1688902964.html)
- O relatorio de sprint do Jira mostra uma linha verde de trabalho registrado quando o board acompanha estimativa restante e tempo gasto. — [Sprint report](https://support.atlassian.com/jira-software-cloud/docs/view-and-understand-the-sprint-report/)
- Azure: velocidade se relaciona com a estimativa de requisitos (pontos), e capacidade com o tempo real das tasks. A unidade de capacidade deve ser a mesma usada em Original Estimate e Remaining Work. Ao dividir uma task em subtasks, o Remaining Work vai so nas subtasks, porque o sistema soma no pai. Recomenda-se tasks de um dia ou menos para reduzir o risco de estimativa ruim. — [Set sprint capacity](https://learn.microsoft.com/en-us/azure/devops/boards/sprints/set-capacity)
- YouTrack: o campo de estimativa do board precisa ser do tipo periodo, inteiro ou float. O campo opcional de estimativa original alimenta o desvio no burndown. O burndown pode ser por quantidade de issues, por estimativa ou por work items (exige estimativa em periodo e time tracking ligado). — [YouTrack agile board settings](https://www.jetbrains.com/help/youtrack/cloud/agile-board-settings.html)
- YouTrack: time tracking fica ligado no sistema por padrao e e habilitado por projeto. Da para configurar horas por dia de trabalho e dias uteis da semana, e definir atributos customizados de work item para categorizar o tempo registrado. Ha relatorios de tempo total por projeto com filtros. — [YouTrack time tracking](https://www.jetbrains.com/help/youtrack/cloud/time-tracking.html)

### Inferences
- Valor ALTO: adicionar `remaining_hours` opcional na tarefa (ou derivar `estimated - soma(worklogs)`) e worklogs por dia (`task_worklogs(task_id, user_id, date, hours, note)`) no lugar de um unico "horas reais". Isso permite burndown diario real, capacidade restante e timesheet por pessoa. A regra "done exige horas" vira "done exige ao menos um worklog".
- Valor MEDIO: entrada de tempo com sufixos ("1h30m", "2d") e conversao configuravel (1d = 8h), como no Jira.
- Valor MEDIO: manter so horas e nao adotar story points. A propria doc do Azure separa velocidade (pontos) de capacidade (horas), mas para 5 a 10 pessoas um so eixo (horas, com dificuldade como proxy de pontos) evita trabalho duplo. A "dificuldade" do SprintFlow ja cumpre o papel de tamanho relativo.
- Valor BAIXO: atributos customizados de worklog (tipo de trabalho). O tipo da tarefa (BE/FE/DB/N8N) ja categoriza.

### Gaps
- Nao conferi se o Jira Cloud ainda tem o "legacy mode" de time tracking nem as diferencas Cloud vs. DC.
- Os timers do YouTrack (iniciar/parar), o calculo do campo Spent Time e a soma no pai nao foram confirmados; a pagina lida nao cobre isso.

## 5. Relatorios e metricas: burndown, burnup, velocidade, relatorio de sprint, CFD, control chart, cycle e lead time

### Takeaway
Os tres oferecem o mesmo nucleo: burndown (com linha ideal), velocidade (por pontos, contagem ou campo), cumulative flow e um scatter de cycle/lead time. A diferenca esta nos detalhes. A linha ideal do Jira fica plana em dias nao uteis e a real sobe com mudanca de escopo. O Azure separa Lead Time (criacao ate conclusao) de Cycle Time (inicio do trabalho ate conclusao) em widgets de painel. O YouTrack escolhe a base do burndown (contagem, estimativa ou tempo registrado). Para o SprintFlow, burndown com escopo visivel, cycle time por tipo e um CFD simples sao os ganhos mais claros.

### Cited Findings
- Burndown do relatorio de sprint do Jira: a linha cinza (ideal) vai do total estimado no inicio ate zero no fim e fica plana em dias nao uteis. A linha vermelha e a soma atual das estimativas nao resolvidas, e sobe ou desce quando itens entram, saem ou sao trabalhados. A linha verde mostra trabalho registrado quando o time tracking esta ativo. — [Sprint report](https://support.atlassian.com/jira-software-cloud/docs/view-and-understand-the-sprint-report/)
- O menu de relatorios do Jira lista burndown, burnup, velocity, control chart, cumulative flow diagram e version report. O relatorio de sprint so existe em boards Scrum e so inclui itens que batem com o filtro salvo do board. — [Sprint report](https://support.atlassian.com/jira-software-cloud/docs/view-and-understand-the-sprint-report/)
- Widget Velocity do Azure: configura-se time, tipo de item, campo de agregacao (story points, contagem ou campo customizado) e numero de sprints, sempre para um so time. — [Azure DevOps widget catalog](https://learn.microsoft.com/en-us/azure/devops/report/dashboards/widget-catalog)
- Widgets Lead Time e Cycle Time do Azure sao scatter plots no estilo control chart. Lead time conta desde a criacao, e cycle time desde o inicio do trabalho ativo ate a conclusao. A doc avisa que eles so servem se o time atualizar o status rapido. — [Lead Time and Cycle Time widgets](https://learn.microsoft.com/en-us/azure/devops/report/dashboards/cycle-time-and-lead-time)
- O catalogo do Azure tem Sprint Burndown e Burndown (Analytics), com escolha de time, iteracao e periodo. A versao legada so mostrava o sprint atual. — [Azure DevOps widget catalog](https://learn.microsoft.com/en-us/azure/devops/report/dashboards/widget-catalog)
- YouTrack: o grafico do board pode ser burndown ou cumulative flow, filtrado por todos os cards do sprint ou por uma query, e o burndown pode ser por contagem, estimativa ou work items. Passar do WIP deixa a barra de progresso do sprint vermelha. — [YouTrack agile board settings](https://www.jetbrains.com/help/youtrack/cloud/agile-board-settings.html)
- YouTrack: os relatorios de tempo mostram o total gasto por projeto, com varios filtros. — [YouTrack time tracking](https://www.jetbrains.com/help/youtrack/cloud/time-tracking.html)

### Inferences
- Valor ALTO: no burndown, destacar a entrada de escopo (degraus para cima) e linha ideal que ignora fins de semana, como no Jira. Isso exige guardar snapshots diarios ou reconstruir pelo historico de atividade (que o SprintFlow ja tem).
- Valor ALTO: cycle time (in_progress → done) e lead time (criacao → done) por tarefa, mostrados por tipo BE/FE/DB/N8N. Sai direto do historico de status, e a mediana e o p85 bastam. Como o Azure avisa, o numero depende de atualizar o status no dia, o que reforca lembretes via n8n.
- Valor MEDIO: um CFD por sprint com os 4 status, para enxergar o gargalo em "testing".
- Valor BAIXO: control chart com desvio padrao, burnup por versao e relatorio de versao.

### Gaps
- Nao li as paginas especificas do burnup, do control chart e do CFD do Jira Cloud (ex.: como o control chart calcula a media movel).
- Nao pesquisei os relatorios nativos do YouTrack alem do board (Issues per..., Time Report, Gantt).
- Os widgets mais novos do Azure (Monitor/Insights da sprint, Analytics views) e a situacao do Analytics/Power BI em 2026 nao foram verificados.

## 6. Automacao e notificacoes

### Takeaway
O Jira Automation e o padrao de mercado em no-code: gatilho, condicoes, acoes, branches e smart values, com gatilhos de sprint e webhook de entrada. O Azure fica nas rules por tipo e estado (secao 3), e o resto vai para Service Hooks e pipelines. O YouTrack usa os mesmos workflows JS (on-change e on-schedule). O SprintFlow ja tem a peca mais importante (n8n + webhooks), entao o que vale copiar e o catalogo de gatilhos e eventos, nao um construtor de regras.

### Cited Findings
- Gatilhos do Jira Automation: item criado, item transicionado (de/para um status especifico ou qualquer um), valor de campo alterado (por campo ou regex, adicionado/removido/qualquer), agendado (intervalo ou cron, com JQL opcional para escolher os itens), sprint criado/iniciado/concluido (num board Scrum, filtravel por regex), webhook de entrada (POST numa URL unica, dados em `{{webhookData}}`) e gatilho manual pelo menu Actions do item (restrito a grupos, pode pedir input). Ha tambem item atribuido, comentado, atualizado, excluido, ligado e movido, alem de gatilhos de DevOps. — [Jira automation triggers](https://support.atlassian.com/cloud-automation/docs/jira-automation-triggers/)
- Jira Automation: condicoes filtram o evento, acoes sao os passos (editar campo, transicionar), branches agem sobre itens relacionados e smart values como `{{issue}}` e `{{fieldChange}}` referenciam dados do gatilho. — [Jira automation triggers](https://support.atlassian.com/cloud-automation/docs/jira-automation-triggers/)
- Rovo "AI automation": o usuario descreve em linguagem natural e recebe um fluxo de automacao gerado. — [Rovo AI features in Jira](https://support.atlassian.com/organization-administration/docs/atlassian-intelligence-features-in-jira-software)
- YouTrack: regras on-schedule e on-demand atualizam issues por agenda ou comando, e on-change reage a mudancas (ver secao 3). O "Workflow Constructor" monta workflows sem codigo. — [YouTrack workflow quick start (JS)](https://www.jetbrains.com/help/youtrack/devportal/Quick-Start-Guide-Workflows-JS.html)
- Azure: rules por estado definem valores e obrigatoriedade sozinhas (ex.: tornar Remaining Work obrigatorio ao ativar). — [Rule samples](https://learn.microsoft.com/en-us/azure/devops/organizations/settings/work/rule-samples)

### Inferences
- Valor ALTO: publicar um conjunto fixo de eventos do dominio (`task.created`, `task.status_changed{from,to}`, `task.assigned`, `sprint.started`, `sprint.completed`, `task.overdue` agendado) num webhook generico para o n8n. Isso equivale aos gatilhos do Jira Automation sem construir um editor: as condicoes e acoes ficam no n8n, que o time ja usa.
- Valor MEDIO: um "gatilho manual" por tarefa (botao que manda a tarefa a um fluxo n8n escolhido) cobre casos como "pedir code review" ou "avisar o cliente".
- Valor MEDIO: regras agendadas classicas para um time pequeno: tarefa em in_progress ha mais de N dias, sprint a 2 dias do fim com X% aberto, tarefa concluida sem horas. Combinam com o relatorio de WhatsApp que ja existe.
- Valor BAIXO: um construtor visual de automacoes dentro do SprintFlow (o n8n ja faz isso) e automacao gerada por IA.

### Gaps
- Nao verifiquei Service Hooks e notificacoes do Azure DevOps (assinaturas por evento), nem o esquema de notificacoes do Jira (notification scheme) e do YouTrack.
- Limites de uso do Jira Automation por plano (execucoes/mes) nao foram pesquisados nesta sessao.

## 7. Permissoes, papeis, dashboards, filtros salvos/linguagens de consulta e edicao em massa

### Takeaway
Os tres tem permissoes granulares por acao (fechar sprint, editar capacidade, registrar/editar/apagar worklogs), filtros salvos como base de boards e backlogs (filtro do board no Jira, saved search no YouTrack, queries no Azure) e dashboards de widgets. Para 5 a 10 pessoas, bastam 2 ou 3 papeis e "visoes salvas" simples.

### Cited Findings
- Jira: fechar sprint exige Jira Administrator ou Manage Sprints. — [Complete a sprint](https://support.atlassian.com/jira-software-cloud/docs/complete-a-sprint/)
- Jira: worklogs pedem Work on Issues, Edit Work Logs e Delete Work Logs. — [Logging work on issues](https://confluence.atlassian.com/jirasoftware/logging-work-on-issues-1688902964.html)
- Jira: o board e definido por um filtro salvo, e o relatorio de sprint so inclui itens que batem com esse filtro. — [Sprint report](https://support.atlassian.com/jira-software-cloud/docs/view-and-understand-the-sprint-report/); [Complete a sprint](https://support.atlassian.com/jira-software-cloud/docs/complete-a-sprint/)
- Jira com Rovo: busca em linguagem natural traduzida para JQL, e um "JQL error fixer" corrige queries com erro na busca avancada. — [Rovo AI features in Jira](https://support.atlassian.com/organization-administration/docs/atlassian-intelligence-features-in-jira-software)
- Azure: ver capacidade exige Contributors, e editar exige Project Administrators ou Team Administrator. O nivel de acesso Stakeholder nao ve capacidade. — [Set sprint capacity](https://learn.microsoft.com/en-us/azure/devops/boards/sprints/set-capacity)
- Azure: Parent/Child e outros links podem ser editados em massa pelo Excel. — [Link Types Reference](https://learn.microsoft.com/en-us/azure/devops/boards/queries/link-type-reference)
- YouTrack: cada board tem dono, projetos gerenciados e permissoes separadas para ver/usar e para editar. O backlog e uma saved search, e o nome do board pode ser usado em comandos e na busca. — [YouTrack agile board settings](https://www.jetbrains.com/help/youtrack/cloud/agile-board-settings.html)
- YouTrack: workflows podem declarar saved searches como requisito. — [YouTrack workflow quick start (JS)](https://www.jetbrains.com/help/youtrack/devportal/Quick-Start-Guide-Workflows-JS.html)

### Inferences
- Valor ALTO: "visoes salvas" (combinacoes de filtro por responsavel, tipo, prioridade, sprint e status) compartilhaveis por URL. O usuario ganha o grosso do valor de JQL/WIQL sem uma linguagem de consulta. A busca em linguagem natural que vira filtro estruturado (como no Rovo) e facil de montar com o endpoint de IA que ja existe.
- Valor MEDIO: edicao em massa no backlog (selecionar N tarefas → mudar sprint, responsavel, prioridade ou status), respeitando as regras de transicao.
- Valor MEDIO: 2 ou 3 papeis (admin/lider: fechar sprint, editar capacidade, apagar; membro: criar, editar e registrar horas; leitor/stakeholder) aplicados por RLS do Supabase. O padrao "Stakeholder" do Azure (ve, mas nao planeja) serve para gestores de fora.
- Valor BAIXO: uma linguagem de consulta propria e dashboards montaveis por widget. As telas fixas de metricas e portfolio do SprintFlow ja cobrem isso.

### Gaps
- Sintaxe e recursos de JQL, WIQL e da linguagem de busca/comandos do YouTrack (ex.: "#Unresolved", comandos como "State In Progress for me") nao foram verificados por fonte nesta sessao.
- Esquemas de permissao do Jira Cloud (project roles) e dashboards/gadgets do Jira e do YouTrack nao foram pesquisados.
- Edicao em massa no Jira (bulk change) e no Azure web (multi-selecao) nao foi verificada.

## 8. Recursos de IA (2025-2026): o que realmente fazem

### Takeaway
A IA nos tres faz, na pratica: (1) escrever, resumir e reformular texto de itens e comentarios, (2) quebrar trabalho em itens filhos com revisao humana antes de criar, (3) transformar linguagem natural em consulta (JQL) ou automacao, (4) prever campos e detectar duplicatas na criacao, e (5) desde 2025, entregar itens a agentes de codigo (GitHub Copilot a partir do Azure Boards) ou expor os dados via MCP (YouTrack). O SprintFlow ja tem endpoint de IA que cria e atualiza tarefas. Os ganhos mais claros sao resumo de tarefa e sprint, quebra em tarefas com confirmacao e sugestao de campos ou duplicatas.

### Cited Findings
- Rovo no Jira (doc oficial): busca em linguagem natural → JQL; "AI automation" (descricao → fluxo); gerar e transformar conteudo (descricoes, comentarios, tom); resumir comentarios; resumo do item (visao geral, status, principais contribuidores, bloqueios e proximos passos); melhorar descricao com estrutura padrao; conteudo relacionado do Confluence (respeitando permissoes); criar itens filhos a partir do pai (aceitar cria os itens ligados); criar itens a partir de Slack ou Teams; corrigir JQL; ligar itens parecidos; sugerir campos na criacao (Components, Labels, Priority, selects customizados) a partir do resumo digitado; detectar duplicatas na criacao. Em beta: descricao a partir de link do Confluence, criar itens no backlog a partir de link do Confluence ou video do Loom, e gerar formulas de campos customizados. — [Rovo AI features in Jira](https://support.atlassian.com/organization-administration/docs/atlassian-intelligence-features-in-jira-software)
- O Rovo vem ligado por padrao nos planos Standard, Premium e Enterprise, nao existe em organizacoes Government e precisa ser ligado a mao em sandboxes. A pagina nao traz datas. — [Rovo AI features in Jira](https://support.atlassian.com/organization-administration/docs/atlassian-intelligence-features-in-jira-software)
- Ha conflito entre fontes sobre plano: um conteudo de terceiros diz que os recursos mais profundos (ex.: AI work breakdown) ficam no Premium/Enterprise, enquanto a doc oficial diz que o Rovo vem ligado do Standard para cima. — [Planyway: Jira AI features](https://planyway.com/blog/jira-ai-features); [Rovo AI features in Jira](https://support.atlassian.com/organization-administration/docs/atlassian-intelligence-features-in-jira-software)
- Azure Boards + GitHub Copilot: no work item, a acao "Create a pull request with GitHub Copilot" pede repositorio, branch e instrucoes opcionais. O Copilot coding agent abre um PR rascunho que fica ligado ao work item. So vao para o Copilot o titulo, os campos de texto grandes, os comentarios e o link do item. Dependencias entre itens nao sao tratadas, entao cada item deve ser autocontido. Exige a integracao Boards-GitHub com repositorios conectados e o coding agent habilitado. Linha do tempo: private preview e public preview em setembro de 2025, GA no sprint 268 (2026). — [Azure DevOps blog: GitHub Copilot for Azure Boards (dez/2025)](https://devblogs.microsoft.com/devops/github-copilot-for-azure-boards/); [GitHub changelog 2025-09-18](https://github.blog/changelog/2025-09-18-assign-azure-boards-work-items-to-copilot-coding-agent-in-public-preview/); [Sprint 268 update](https://learn.microsoft.com/en-us/azure/devops/release-notes/2026/boards/sprint-268-update); [Work item integration with GitHub Copilot](https://learn.microsoft.com/en-us/azure/devops/boards/github/work-item-integration-github-copilot)
- A doc de capacidade do Azure (2026) aponta o Azure DevOps MCP Server para assistencia de IA na tarefa. — [Set sprint capacity](https://learn.microsoft.com/en-us/azure/devops/boards/sprints/set-capacity)
- YouTrack AI Assistant: resume descricoes de issues e artigos, sugere titulos alternativos, resume um trecho selecionado e ajuda a redigir e corrigir comentarios e o tom. So funciona em issues com descricao (sem descricao, o menu fica inativo). Cada interacao gasta um credito, com renovacao semanal, e os recursos de escrita embutidos nao gastam credito. — [YouTrack Cloud AI Assistant](https://jetbrains.com/help/youtrack/cloud/ai-assistant.html); [YouTrack JetBrains AI (2026.1)](https://www.jetbrains.com/help/youtrack/cloud/2026.1/jetbrains-ai.html)
- YouTrack 2025.3 lancou um Remote MCP Server, que deixa LLMs e IDEs externos ler dados do YouTrack e criar ou atualizar issues, alem de dar aos admins mais controle sobre quais recursos de IA ficam ativos. — [YouTrack 2025.3 what's new](https://www.jetbrains.com/youtrack/whatsnew/2025-3/); [JetBrains blog out/2025](https://blog.jetbrains.com/youtrack/2025/10/youtrack-introduces-a-remote-mcp-server-and-new-apps/)
- As fontes do YouTrack divergem sobre dados: uma pagina do Server 2025.3 diz que os dados sao processados internamente e nunca vao para IA externa, e a pagina Cloud diz que as requisicoes vao ao provedor de LLM. Sao implantacoes diferentes. — [YouTrack Server 2025.3 JetBrains AI](https://www.jetbrains.com/help/youtrack/server/2025.3/jetbrains-ai.html); [YouTrack Cloud JetBrains AI](https://www.jetbrains.com/help/youtrack/cloud/jetbrains-ai.html.md)
- Sobre IA em retro e planejamento de sprint no Jira (resumo de retro a partir de itens concluidos e bloqueios; perguntar ao Rovo quais tarefas dependem de trabalho inacabado), as fontes sao um blog de terceiros e material de treinamento, nao doc de recurso. — [Planyway: Jira AI features](https://planyway.com/blog/jira-ai-features); [Atlassian AI planning guide](https://www.atlassian.com/collections/teamwork/guides/ai-planning)

### Inferences
- Valor ALTO: "resumo do item" no formato Rovo (status, quem contribuiu, bloqueios, proximo passo) para tarefas longas e para o sprint inteiro. Isso alimenta direto o relatorio de WhatsApp e a retro.
- Valor ALTO: quebra de uma tarefa ou objetivo em tarefas sugeridas, com tela de revisao antes de gravar (todos os fornecedores mantem o humano aprovando). O endpoint de IA ja cria tarefas, e falta o passo de "proposta → aceitar".
- Valor MEDIO: sugerir tipo, prioridade e dificuldade a partir do titulo e avisar de possivel duplicata na criacao. Uma busca por similaridade (pgvector no Supabase) ou o proprio LLM resolvem.
- Valor MEDIO: expor um MCP server do SprintFlow (como o YouTrack fez) para os devs criarem e atualizarem tarefas de dentro do Claude/IDE. A skill `sprintflow-sync` ja aponta nessa direcao.
- Valor BAIXO: agente de codigo disparado da tarefa (como Azure + Copilot). Ate os fornecedores dizem que o item precisa ser autocontido e sem dependencias.

### Gaps
- Nao verifiquei os agentes Rovo especificos (ex.: "Readiness Checker", "Work Breakdown" agent) nem seus limites de credito/uso em 2026.
- Nao verifiquei se existe "Copilot" nativo dentro do Azure Boards (ex.: resumo de work item) alem da integracao com o GitHub Copilot coding agent e do MCP Server.

## 9. Problemas conhecidos e criticas (o que um time pequeno deve evitar)

### Takeaway
As reclamacoes que mais se repetem sobre o Jira sao curva de aprendizado ingreme com interface complexa, lentidao (sobretudo em transicoes e com muitos projetos) e custo. Revisores de times pequenos dizem que ele "pesa" e que configurar um workflow simples demora. As proprias docs mostram fragilidades estruturais: "concluido" depende da ultima coluna, o fechamento de sprint falha com filtro complexo, as metricas de lead/cycle time dependem de disciplina de status, e a IA depende do plano e de creditos.

### Cited Findings
- No G2, o Jira tem cerca de 7.900 reviews com media 4.3/5. Os contras mais citados sao curva de aprendizado ingreme com interface complexa e lentidao, com lag em transicoes de tickets especialmente com varios projetos. O custo e recorrente para times maiores. O resumo agregado cita lentidao em projetos grandes em ~325 reviews e custo em ~177. — [G2 Jira reviews](https://g2.com/products/jira/reviews?page=9); [G2 review summary](https://www.g2.com/survey_responses/jira-review-3379014)
- Reviews do Capterra (2025-2026): "pesado para um time pequeno", "pesado para projetos pequenos", configurar um workflow simples leva tempo demais, preco alto para times pequenos e startups, e lentidao dependendo do tamanho do projeto. Alguns destacam o plano gratuito como bom para times pequenos. — [Capterra Jira reviews](https://www.capterra.com/p/19319/JIRA/reviews/)
- Fragilidades documentadas: no Jira, o fechamento de sprint pode falhar se o filtro do board for complexo demais, itens concluidos nao ganham data de fechamento, e sprint e meta nao vao junto quando o item muda de espaco. — [Complete a sprint](https://support.atlassian.com/jira-software-cloud/docs/complete-a-sprint/); [Sprint report](https://support.atlassian.com/jira-software-cloud/docs/view-and-understand-the-sprint-report/)
- Azure: os widgets de Lead/Cycle Time so sao uteis se o time atualizar o status rapido. — [Lead Time and Cycle Time widgets](https://learn.microsoft.com/en-us/azure/devops/report/dashboards/cycle-time-and-lead-time)
- YouTrack: a IA gasta creditos semanais e fica inativa em issues sem descricao. — [YouTrack Cloud AI Assistant](https://jetbrains.com/help/youtrack/cloud/ai-assistant.html)
- Comunidade do JPD: formulas de pontuacao so acessam alguns campos dos itens usados como insight. — [Atlassian Community thread](https://community.atlassian.com/t5/Jira-Product-Discovery/Insight-fields-to-factor-into-idea-scoring-formulas/m-p/2310557)

### Inferences
- Evitar no SprintFlow: status e workflows configuraveis por projeto, esquemas de permissao e de campos, e uma linguagem de consulta propria. Sao exatamente as fontes da reclamacao "complexo e lento de configurar". A forca de uma ferramenta interna e ter opiniao: 4 status fixos, regras fixas em codigo e poucas telas.
- Evitar: telas lentas em transicoes. Mover cards com update otimista no React e validar as regras no backend, com rollback visual se falhar.
- Fazer: sempre gravar timestamps de transicao (`started_at`, `done_at`, entrada e saida de cada status). Isso resolve a falta de data de fechamento do Jira e da base a cycle time, carry-over e burndown sem depender de snapshot.
- Fazer: lembretes automaticos (n8n/WhatsApp) para status parado, porque toda metrica de fluxo depende de status atualizado, como o proprio Azure avisa.

### Gaps
- Nao reuni criticas equivalentes (G2/Capterra) para Azure Boards e YouTrack nesta sessao. A comparacao de dores fica assimetrica e baseada so no Jira.
- As contagens do G2 vem de pagina agregada e podem nao refletir so 2025-2026.
