# Documentação do SprintFlow

> Atualizada em 15/12/2026, a partir do código da branch `dev`. Até o commit `d006bb3` (Planning com datas editáveis, Novo usuário pelo Admin, Teste/QA, planilha na planning, ajustes dos disparos e resumo diário para o dono do projeto) tudo já está na `main` pelo PR #11; a ordenação do Teste, a nova Semana do time e as reações entraram depois, na `dev`. Onde aparece *(local)*, é uma marca antiga de funcionalidade que nasceu como mudança local (Métricas, relatórios automáticos, Hall da Fama, Disputa da sprint e outras); hoje todas estão no código.

O SprintFlow é o gestor de projetos interno da equipe de Inovação da HubVision. Ele organiza projetos em sprints e quadro kanban, registra o tempo gasto em cada tarefa (em minutos), mostra a saúde dos projetos e premia a equipe com troféus. Também recebe tarefas direto das sessões de desenvolvimento com IA e manda resumos automáticos por e-mail e WhatsApp.

- **Parte 1** explica os papéis, como eles se relacionam e o caminho que uma tarefa percorre.
- **Parte 2** é o manual de uso, um capítulo por papel.
- **Parte 3** é para quem mantém o sistema: stack, banco, integrações, deploy.

## Parte 1 — Como o sistema funciona

### 1.1 Os papéis

O SprintFlow tem só dois perfis de sistema: **Administrador** e **Usuário**. O que um usuário pode fazer depende também do papel dele em cada projeto. O **QA** não é um terceiro perfil: é uma marca na conta (`profiles.is_qa`) que o Admin liga ou desliga em Configurações › Usuários. O **Gestor** também é uma liberação na conta (tabela `manager_access`): vê a tela **Gestor** (`/gestor`) e cria pedidos por ela, mas não altera nem apaga o que já existe.

| Papel | Quem é | O que faz, em uma frase |
| :-- | :-- | :-- |
| **ADMIN** | Quem administra o SprintFlow | Vê e edita todos os projetos, mesmo sem ser membro, gerencia os usuários e configura os relatórios automáticos. |
| **DONO DO PROJETO** | Quem criou o projeto | Tudo o que o membro faz, mais montar a equipe do projeto e excluir o projeto. |
| **MEMBRO** | Quem foi colocado na equipe de um projeto | Cria e move tarefas, cria e conclui sprints, aponta o tempo gasto em minutos, comenta e anexa arquivos. |
| **QA** *(marca na conta)* | Quem testa o que os devs mandam para *Testando* | Testa, aprova (a atividade vira *Concluído*) ou reprova com motivo (volta para *Fazendo*) no quadro **Teste**. Admin faz o mesmo. Pode ser Usuário ou Admin. |
| **INTEGRAÇÃO (IA)** | Assistente de IA ou script do dev | Cria e atualiza tarefas em lote pelo endpoint `dev-tasks-sync`, em nome de um usuário. |

Regras de acesso:

- O perfil de sistema fica em `user_roles` (`admin` ou `user`). Quem não tem linha nessa tabela é **Usuário**.
- Dono e membro são definidos por projeto: o dono está em `projects.user_id`, e a equipe em `project_members`. O dono entra na equipe sozinho quando cria o projeto.
- O Admin entra em todo projeto, mas só **aparece** na equipe dos projetos em que foi colocado.
- Todas as telas exigem login. O que cada pessoa vê dentro delas é filtrado pelo banco (RLS): fora o Admin, ninguém enxerga projeto, sprint ou tarefa de um projeto do qual não faz parte.
- Quem tenta abrir **Usuários** sem ser Admin vê só uma mensagem de acesso negado.

### 1.2 Quem enxerga o quê

| Tela (menu) | Rota | ADMIN | USUÁRIO |
| :-- | :-- | :-: | :-: |
| Projetos | `/dashboard` | ✅ todos | ✅ só os seus |
| Diário de atividades | `/log?project=…` | ✅ | ✅ se for membro |
| Visão geral | `/visao-geral` (ou `/portfolio`) | ✅ todos os projetos | ✅ só os seus |
| Métricas *(local)* | `/metricas` | ✅ equipe + relatórios automáticos | ✅ só os seus projetos |
| Sprints | `/sprints?project=…` | ✅ | ✅ se for membro |
| Quadro da sprint | `/sprint-board?project=…&sprint=…` | ✅ | ✅ se for membro |
| Roadmap | `/roadmap?project=…` | ✅ | ✅ se for membro |
| Movimentações | `/movimentacoes` | ✅ todos os projetos | ✅ só os seus |
| Automação IA | `/automacao-ia` | ✅ | ✅ |
| Usuários | `/admin` | ✅ | — |
| Disparos | `/configuracoes/disparos` | ✅ | — |
| Planning semanal | `/planning` | ✅ | — |
| Teste (QA) | `/teste` (card fixo em Projetos) | ✅ age | ✅ vê; só o QA age |

Fora do menu: `/login`, `/forgot-password`, `/reset-password` e as telas abertas pelos cards fixos de Projetos: `/bugs`, `/backlog-sem-projeto` e `/teste`. A rota `/project/:projectId` existe, mas só mostra "Em construção".

O menu é uma coluna de ícones à esquerda, que mostra o nome ao passar o mouse. Em telas estreitas vira uma fileira abaixo do topo. **Sprints** e **Roadmap** levam junto o projeto que está aberto. Fora de um projeto, os dois abrem um seletor de projetos.

### 1.3 Como os papéis se relacionam

```mermaid
flowchart LR
    ADMIN["ADMIN<br/>gerencia usuários e relatórios"]
    DONO["DONO<br/>cria o projeto e a equipe"]
    MEMBRO["MEMBRO<br/>planeja e executa"]
    IA["INTEGRAÇÃO (IA)<br/>registra o que foi feito"]
    EQUIPE["Gestores e grupo geral<br/>(WhatsApp)"]

    ADMIN -- "cria contas, dá perfil Admin,<br/>desativa e exclui usuários" --> DONO
    DONO -- "adiciona à equipe do projeto" --> MEMBRO
    MEMBRO -- "cria sprints e tarefas,<br/>move no quadro, aponta minutos" --> MEMBRO
    IA -- "cria e atualiza tarefas<br/>por nome de projeto e sprint" --> MEMBRO
    MEMBRO -- "conclui a sprint:<br/>troféus e retrospectiva" --> DONO
    ADMIN -- "configura e dispara<br/>os relatórios" --> EQUIPE
```

Em palavras:

1. **O Admin cria a conta.** Em Configurações › Usuários, *Novo usuário* cria a conta com e-mail e senha (a tela de login não permite mais criar conta sozinho). O Admin também decide quem é Admin e quem é QA, e pode desativar ou excluir contas.
2. **O dono cria o projeto.** Escolhe o tipo (*Padrão*, com sprints e kanban, ou *Diário de atividades*) e monta a equipe buscando colegas por e-mail.
3. **A equipe planeja.** Cria sprints com objetivo e datas, e tarefas com prioridade, dificuldade, tipo, responsável e dependência.
4. **A equipe executa.** Move as tarefas no quadro de *A fazer* até *Concluído*. Ao concluir, informa os minutos gastos.
5. **A IA também registra.** No fim de uma sessão de desenvolvimento, o assistente de IA manda as tarefas feitas e planejadas para o endpoint, e elas aparecem no projeto.
6. **A sprint fecha.** Ao concluir a sprint saem os troféus da equipe. O Roadmap mostra a retrospectiva, a velocidade e a saúde do projeto.
7. **Gestores acompanham.** A Visão geral compara os projetos. *(local)* As Métricas mostram o ritmo da equipe, e os relatórios automáticos mandam um resumo diário no WhatsApp privado dos gestores e um semanal no grupo geral.

### 1.4 O ciclo de vida da tarefa

```mermaid
stateDiagram-v2
    [*] --> backlog: tarefa criada
    backlog --> in_progress: começa (dependência precisa estar concluída)
    in_progress --> testing
    testing --> done: aprovada pelo QA ou Admin
    in_progress --> done: informa os minutos gastos
    backlog --> done: informa os minutos gastos
    done --> in_progress: reaberta
    testing --> in_progress: reprovada no teste (motivo)
    in_progress --> blocked: sinaliza impedimento (justificativa)
    blocked --> in_progress: resolve (volta de onde saiu)
    done --> [*]
```

| Status | Nome na tela | Significado |
| :-- | :-- | :-- |
| `backlog` | A fazer | Planejada, ainda não começou. |
| `in_progress` | Fazendo | Em execução. |
| `testing` | Testando | Pronta, na fila do QA (ver *Teste*, em 2.1). Para entrar, o dev responde 4 perguntas para o QA e informa o tempo gasto. Só o QA ou um Admin leva *Testando* para *Concluído*. Nos projetos de apontamento só existe em *Tarefas avulsas*. |
| `blocked` | Impedida | Não consegue avançar, com motivo e justificativa registrados. Existe também no Diário. |
| `done` | Concluído (no Diário: Feito) | Entregue, com os minutos gastos registrados. |

As colunas do quadro não têm ordem obrigatória: dá para mover uma tarefa de qualquer coluna para qualquer outra.

**Impedimentos.** Quando uma tarefa não consegue avançar, alguém da equipe sinaliza o impedimento: arrastando o cartão para *Impedida*, pelo menu do cartão (*Sinalizar impedimento*) ou no detalhe da tarefa. Abre uma janela com o **motivo** (depende de outra pessoa, de outra tarefa, precisa estudar, aguardando cliente/terceiro, problema técnico, outro) e a **justificativa**, obrigatória (mínimo de 10 caracteres). O cartão fica vermelho com "Impedida há N dias" e o motivo. Para destravar, *Resolver impedimento* (ou arrastar para fora da coluna): escreve-se, se quiser, como foi resolvido, e a tarefa volta para a coluna de onde saiu (ou para a coluna onde foi solta; indo para *Concluído*, pede os minutos). O detalhe da tarefa guarda o histórico: quem sinalizou, quando, por quê, quem resolveu, como e por quanto tempo ficou parada.

- Tarefa concluída não pode ser impedida (reabra antes).
- Impedida não conta como "em andamento" nem como "parada"; nas Métricas e no resumo diário ela aparece à parte.
- Impedir uma tarefa que nem começou é permitido; começar continua exigindo a dependência concluída.
- Impedir não marca a tarefa como iniciada (o tempo de ciclo não conta a partir daí).
- Encerrar a sprint trata a impedida como aberta: ela vai para o destino escolhido ainda impedida.
- A IA (endpoint) não impede tarefas. Se ela mudar o status de uma tarefa impedida, o impedimento é fechado automaticamente.

**Demanda do impedimento.** Na janela de sinalizar, a opção *Criar demanda para resolver* cria uma tarefa no **backlog do projeto** (sem sprint), com o **responsável** escolhido entre os membros do projeto e o título sugerido "Destravar: …" (editável). A prioridade é a da tarefa impedida, no mínimo *Alta*. Um impedimento já aberto também pode ganhar a demanda depois (*Criar demanda*, no menu do cartão ou no detalhe). As duas ficam ligadas e clicáveis:

- no cartão impedido aparece o selo **Demanda PC-14 · Fulano**, que abre o detalhe da demanda;
- no detalhe da tarefa impedida, a demanda aparece com status e responsável;
- no detalhe da demanda, a seção **Esta demanda destrava** leva de volta à tarefa impedida.

Quando a demanda é concluída (por qualquer pessoa ou pela IA), o impedimento é resolvido sozinho, com a nota "Resolvido automaticamente: a demanda … foi concluída", e a tarefa volta para a coluna de onde saiu. Se a volta não for possível (por exemplo, a tarefa depende de outra ainda aberta), o impedimento continua aberto para alguém resolver à mão; a demanda fica concluída normalmente. Excluir a demanda não resolve o impedimento.

**Pessoa e tarefa no impedimento.**

- *Dependo de outra pessoa*: a janela pede **de quem** (obrigatório; só membros do projeto, sem você mesmo). A opção *Criar uma tarefa para essa pessoa resolver* já vem marcada, com ela como responsável. O cartão mostra "Dependo de outra pessoa (Ana)" e o detalhe, "Depende de Ana".
- *Dependo de outra tarefa*: escolha **uma tarefa que já existe** no projeto (não concluída) **ou crie uma nova** com responsável. Concluir essa tarefa destrava a impedida, como a demanda.
- Nos outros motivos, criar a demanda continua opcional.

**Avisos (sino).** O sino no topo mostra os avisos da pessoa, com a contagem dos não lidos (confere a cada minuto e ao voltar para a aba). Clicar no aviso marca como lido e abre a tarefa: no quadro da sprint, no Roadmap (tarefa do backlog) ou no Diário. Há *Marcar todos como lidos*. Os avisos nascem no banco, então valem também para o que a IA fizer:

| Aviso | Quem recebe |
| :-- | :-- |
| "Fulano depende de você em …" | a pessoa citada em *Dependo de outra pessoa* |
| "Nova tarefa para você: …" | o responsável pela demanda criada |
| "Sua tarefa … está travando outra" | o responsável pela tarefa ligada em *Dependo de outra tarefa* |
| "Sua tarefa foi destravada: …" | quem sinalizou, quando outra pessoa (ou a demanda concluída) resolve |
| "Para testar: …" (`qa_testing`) | os QAs ativos (sem nenhum QA ativo, os Admins), quando uma atividade entra em *Testando* |
| "Aprovada no teste: …" (`qa_approved`) | o responsável pela atividade (sem responsável, quem a criou) |
| "Reprovada no teste: …" (`qa_rejected`) | o responsável (sem responsável, quem criou), com o motivo |

Ninguém recebe aviso do que ele mesmo fez (o QA que aprova ou reprova não é avisado), nem contas desativadas, e a mesma pessoa não recebe dois avisos pelo mesmo impedimento. Avisos lidos há mais de 90 dias são apagados sozinhos (pg_cron `notifications-cleanup`, 03:30 de Brasília).

**E-mail dos avisos.** Cada aviso também vai por e-mail para a pessoa (assunto = título do aviso, o motivo e o botão *Abrir no SprintFlow*, que leva à tarefa no site publicado). O SprintFlow monta o e-mail e entrega a um webhook do n8n (fluxo `n8n/sprintflow-avisos-email.workflow.json`), que envia como `SprintFlow <agenda@hubvision.com.br>` pelo SMTP da HubVision (credencial *Agenda Skymail*). Não usa a fila de e-mail do Lovable: o banco não tem o schema `pgmq`. Só avisos das últimas 24 h viram e-mail; endereços bloqueados (descadastro ou devolução), contas desativadas e pessoas sem e-mail ficam de fora, com o motivo gravado no aviso. O Admin controla em **Configurações › Disparos › E-mail dos avisos**: a chave liga e desliga na hora (só liga com webhook salvo); em *Configurar* ficam *Enviar teste para mim* e, em **Avançado**, o webhook e o segredo do n8n. Os últimos envios aparecem em **Últimos envios**, no filtro *E-mail dos avisos*.

Regras que valem para todos:

- **Concluir exige minutos gastos.** Toda tarefa que passa para *Concluído* precisa de minutos gastos maiores que zero. A tela pede o número e o banco recusa sem ele (trigger `validate_roadmap_item`). A regra vale só na passagem para *Concluído*: editar uma tarefa já concluída não pede o tempo de novo, e concluir vindo de *Testando* (aprovação do QA) também não, porque o tempo já foi pedido ao entrar em *Testando*.
- **Tempo apontado é sempre em minutos.** O campo aceita minutos (`90`) e, por conveniência, `1h30`, `2h` ou `1:30`. Mostra a conversão ao lado ("= 1h 30min"), tem atalhos de 15, 30, 60, 90 e 120 min e avisa quando o número é tão baixo (menos de 5) que parece ter sido digitado em horas. Somas aparecem como "45 min" ou "2h 30min". Tempo de relógio (há 3h, tempo de ciclo, dias restantes, horário de envio) continua em horas e dias.
- **Tempo informado e tempo do relógio.** Onde aparece o tempo gasto (janela da atividade, Diário de atividades e ficha da atividade na tela do Gestor) vêm duas linhas: o tempo **informado** pela pessoa e, embaixo, o que o **relógio** mediu, só como referência. Vale sempre o informado: horas, relatórios, metas e a tela do Gestor somam só ele. Sem a migration `20270114000000_tempo_do_relogio.sql`, a linha do relógio não aparece.
- **Dependência trava o início.** Uma tarefa pode depender de outra do mesmo projeto. Enquanto a outra não estiver concluída, ela não sai de *A fazer*. O banco também recusa dependência de si mesma, de outro projeto ou em círculo.
- **Quem pode concluir.** Pela tela, só concluem uma tarefa o criador, o responsável, o dono do projeto, o dono da sprint ou um Admin. Essa regra está só na tela, não no banco.
- **Histórico automático.** Toda criação e toda troca de status ficam registradas em `roadmap_item_activity`, com quem fez e quando. É daí que saem a chama do dia, os troféus e as métricas.
- **Movimentações.** Tudo o que muda numa tarefa fica em `task_events`: criação, coluna, sprint, responsável, prioridade, prazo, título, descrição, tempo gasto/estimado, projeto, impedimentos e exclusão — com quem fez, quando, de → para e a justificativa. O registro só cresce (ninguém edita nem apaga) e continua existindo depois que a tarefa é excluída. Aparece no **Histórico** de cada tarefa e na tela **Movimentações** (`/movimentacoes`), com filtros por projeto, sprint, pessoa, tipo e período; clicar leva à tarefa.
- **Trocar de sprint pede justificativa.** *Mover para outra sprint* (menu do cartão no quadro e *Ações* no detalhe) e *Planejar na sprint* (backlog do Roadmap e *Ações* no detalhe) abrem a janela com o destino e a justificativa. É obrigatória ao sair de uma sprint (para outra ou para o backlog) e, do backlog, quando a sprint de destino já começou; planejar numa sprint que ainda não começou é livre. O banco recusa a troca sem justificativa, e só aceita sprint aberta do mesmo projeto. O *Encerrar sprint* escreve a justificativa sozinho; o endpoint de IA aparece como "Sistema / IA".
- **Tarefa sem sprint é backlog do projeto.** Ela aparece no Roadmap, em *Backlog do projeto*. Excluir uma sprint não apaga as tarefas: elas voltam para o backlog do projeto.
- **Tipos de tarefa:** `BE`, `FE`, `DB` e `N8N`. **Prioridades:** Baixa, Média, Alta, Crítica. **Dificuldades:** Fácil, Médio, Difícil.

O projeto tem três situações: **Ativo**, **Concluído** e **Suspenso**. A sprint tem duas na tela: **ativa** e **concluída**. Concluir a sprint grava `status = completed` e a data em `finished_at`.

## Parte 2 — Passo a passo por papel

### 2.0 Comum a todos

**Criar conta.** Não há cadastro pela tela de login: peça a um Admin, que cria a conta em Configurações › Usuários › *Novo usuário* (a conta já nasce confirmada).

**Login.** Em `/login`, com e-mail e senha. Conta desativada pelo Admin não entra.

**Esqueci a senha.** *Esqueceu a senha?* envia um link para `/reset-password`, onde se define a nova senha (mínimo 6 caracteres). Depois de trocar, o sistema desconecta e pede login de novo.

**Topo da tela.** Mostra a sua foto e o seu apelido (ou o e-mail, sem apelido) e o botão *Sair*. Clicar na foto abre **Meu perfil**, onde você escolhe o apelido (até 40 caracteres) e a foto, e liga ou desliga **Receber reações do time**. A partir da terceira tarefa diferente que você conclui no dia, aparece uma **chama** com o número. Ela some sozinha na virada do dia.

**Ajuda (ponto de interrogação no topo, ao lado do sininho).** Abre dois itens:
- **Tutorial guiado**: escurece a tela e acende, um por vez, o que está sendo explicado, com *Voltar*, *Próximo* e *Pular* (setas do teclado andam, Esc fecha). Os passos mudam conforme o perfil: o membro vê *Sprints da equipe*; o Admin vê *Planning* e *Configurações* com Usuários e Disparos; quem dá suporte ao gestor vê também o item *Gestor*; o gestor passa só pela tela dele (Fazendo agora, horas, Novo pedido), sininho e perfil. No celular o cartão fica preso embaixo (ou em cima, se o que está aceso estiver na metade de baixo). Sem animação para quem pediu menos movimento no aparelho.
- **Novidades**: lista das entregas recentes, cada uma com um botão que leva até a tela dela, e só as das telas que a pessoa pode abrir. Abre sozinha uma vez por pessoa a cada leva de novidades e só volta quando houver novidade nova; uma bolinha no ponto de interrogação avisa o que ainda não foi visto. Para incluir uma novidade, acrescente um item no topo de `NEWS` em `src/lib/whats-new.ts`, com um `id` novo e o público (`member`, `admin`, `manager`).

**Carregamento.** As telas são baixadas em segundo plano logo depois da primeira, então trocar de tela não espera. Erro ao carregar dados vira uma mensagem amigável na tela.

### 2.1 MEMBRO

Menu: Projetos · Minhas tarefas · Planning (Admin; para os outros, *Sprints da equipe*) · Relatórios (Visão geral · Ritmo da equipe · Movimentações) · Configurações (Usuários e Disparos só Admin · Automação IA). Sprints e Roadmap são abas dentro de cada projeto; Bugs e Backlog sem projeto são cards fixos em Projetos.

#### Rotina do dia

1. **Abra Projetos.** Os seus projetos aparecem em cartões, separados nas abas *Ativos*, *Concluídos* e *Suspensos*. Cada cartão mostra o responsável designado (quem tem mais tarefas atribuídas no projeto), a equipe e quando o projeto foi mexido por último.
2. **Veja suas pendências.** O botão **Minhas pendências** abre as tarefas não concluídas atribuídas a você, agrupadas por projeto, com status, prioridade e prazo.
3. **Abra um projeto.** Clicar no cartão leva às Sprints do projeto ou, se for um projeto de diário, ao Diário de atividades.
4. **Abra a sprint ativa** com **Ver quadro** e trabalhe no kanban.

O botão **Equipe** lista as pessoas que você enxerga: você e quem divide projeto com você.

#### Minhas tarefas (`/minhas-tarefas`) *(local)*

Tudo que está com você, de todos os projetos. No topo, os **contadores** de cada situação — *Atrasadas*, *Impedidas*, *Em andamento*, *A fazer*, *Sem projeto*, *Previstas no planning* e *Concluídas (7 dias)* — que também servem de filtro (clicar mostra só aquela; *Todas* volta). Embaixo, busca (título, código ou projeto, sem acento) e filtro por projeto, com *Limpar filtros*.

- Cada situação é um cartão, **de 10 em 10** (*1–10 de 35 · Anterior / Próxima*). Seções vazias não aparecem; sem nada, um aviso *Tudo em dia*.
- Linha: código, título, selo Bug, projeto · sprint (ou *Backlog do projeto*) · prazo. O status só aparece onde há mais de um (Atrasadas, Em andamento); a prioridade só quando é **Alta** ou **Crítica**. Clicar abre a tarefa (quadro da sprint, Diário ou Roadmap).
- **Concluídas nos últimos 7 dias**: fechada por padrão (clique para mostrar); conta pela **data de conclusão**; cada linha com ✓, o dia em que foi concluída e o tempo gasto.
- **Sem projeto**: itens do Backlog sem projeto em que você é o responsável, com **Escolher projeto** (abre o item no Backlog sem projeto já com a janela *Mandar para um projeto*).
- **Previstas no planning**: atividades do planning **em preparação** que já estão com você (só leitura; viram tarefas quando o Admin finalizar).

**Avisos no sino:** ao **finalizar o planning**, cada responsável recebe **um aviso por atividade** (*Nova tarefa para você: HP-42 Ajustar triagem*), que abre a tarefa — inclusive quem finalizou, se for responsável. Quando um item do **Backlog sem projeto** fica com você (veio do planning, ou alguém anotou/editou com você de responsável), chega o aviso *Atividade sem projeto para você*, que abre o item no Backlog sem projeto; se ele já virou tarefa, o aviso abre a tarefa.

#### Minha semana (`/minhas-tarefas?aba=semana`)

Em **Minhas tarefas**, a aba **Minha semana** mostra o plano da semana feito no Planning (só leitura): a semana, o objetivo, os dias sem trabalho, quantas tarefas você concluiu, o tempo estimado contra as suas horas disponíveis (barra verde, amarela ou vermelha), o tempo gasto nas concluídas e quantas nasceram **depois do planning** (selo *Não planejada*; a que já existia e só entrou depois leva *Antes do planning* e não conta). Clicar numa tarefa abre o quadro. O aviso *Sua semana* do sino leva direto para essa aba. Sem planning em andamento, a aba avisa.

**Semana fechada.** Quando o planning seguinte é finalizado, a semana anterior fecha: status, tempo gasto, estimativa e sprint das tarefas dela não mudam mais (excluir também não). O detalhe da tarefa mostra *Semana fechada (30/11 a 04/12)*. Só o **Admin** corrige, pelo botão **Ajustar semana fechada** (status, tempo gasto e motivo obrigatório), e o ajuste fica em Movimentações com o motivo. A Automação IA não é barrada.

#### Sprints da equipe (`/sprints`, fora de um projeto)

Uma sprint pode reunir **vários projetos** (sprint da equipe). Abrir **Sprints** fora de um projeto mostra todas as sprints que a pessoa enxerga:

1. **Números do momento**: em andamento, planejadas, prazo vencido e sobreposições.
2. Blocos que **abrem e fecham** ao clicar no título:
   - **Projetos em mais de uma sprint ao mesmo tempo** (fechado): um item por projeto, com as sprints em etiquetas clicáveis. Conta só sprints em andamento ou planejadas.
   - **Sprints antigas para revisar** (fechado): sprints não encerradas cujo prazo acabou há **mais de 3 meses** (o Admin muda o número no próprio bloco: 2, 3, 4, 6 ou 12 meses; fica em `app_settings.stale_sprint_months`). Cada linha mostra datas, "terminou há N meses", projetos e quantas tarefas foram concluídas. Marque uma ou várias (ou *Selecionar todas*) e escolha:
     - **Encerrar** (recomendado): as concluídas ficam no histórico da sprint e as abertas voltam para o backlog do projeto. Pede o motivo.
     - **Excluir**: só para sprints **sem tarefa concluída** (o botão fica bloqueado e explica por quê). Pede o motivo; nenhuma tarefa é apagada.
     - **Manter**: a sprint sai da revisão e volta para a lista de prazo vencido.
     Tudo ou nada (`review_old_sprints`): se uma sprint falhar, nenhuma muda. O motivo fica em Movimentações.
   - **Sprints com prazo vencido sem encerrar** (fechado): as que passaram do fim há menos tempo (ou foram mantidas), com "venceu há N dias" e o botão **Encerrar**. Elas não entram nas sobreposições.
   - **Linha do tempo** (aberto): sprints em andamento e planejadas, com marcas de mês e a linha de hoje; *Incluir vencidas* mostra também as vencidas recentes (as antigas ficam só no bloco de revisão). Passar o mouse mostra nome, datas e situação; clicar abre o detalhe.
3. Abas **Abertas** e **Encerradas**, busca, e um cartão por sprint com datas, situação, projetos e progresso.
4. **Nova sprint**: nome, objetivo, início, fim e os **projetos** (seleção múltipla; diário de atividades não entra). Ao escolher as datas, a janela avisa ao vivo: em vermelho, projeto que já está em outra sprint no mesmo período (só salva com *Entendi, salvar mesmo assim*); em azul, só as datas cruzando, sem projeto em comum. Sprints encerradas não contam.
5. **Editar**: as mesmas informações. Tirar um projeto da sprint pede o motivo, e as tarefas abertas dele voltam para o backlog do projeto (registrado em Movimentações).
6. **Ver projetos e tarefas**: por projeto, o progresso e as tarefas que fazem parte da sprint (status e responsável), com **Abrir quadro** daquele projeto. Projeto de que a pessoa não participa aparece só como "um projeto de que você não participa".
7. **Encerrar** e **Excluir**. Excluir pede o motivo e devolve **todas** as tarefas ao backlog do projeto de cada uma — nenhuma tarefa é apagada. Sprint com **tarefa concluída não pode ser excluída** (perderia o histórico de velocidade e troféus): encerre.

O quadro (`/sprint-board`) continua por projeto: mostra só as tarefas do projeto aberto e, numa sprint da equipe, botões no topo trocam para o quadro de outro projeto da mesma sprint. Na tela de sprints de um projeto, a sprint da equipe aparece com o selo **Equipe · N projetos**. Ao encerrar, a sprint de destino precisa ter ao menos um projeto em comum; as tarefas abertas de projetos que não estão nela voltam para o backlog. A nova sprint criada no encerramento leva os mesmos projetos.

#### Sprints (`/sprints`)

1. A tela separa **Sprints ativas** e **Sprints concluídas**, com busca e filtro *Todas / Ativas / Concluídas*.
2. Cada sprint ativa mostra o objetivo, o progresso (tarefas concluídas sobre o total) e o prazo: "N dias restantes", "Termina hoje" ou "Atrasada há N dias".
3. **Nova sprint**: nome, objetivo, início e fim. O fim não pode ser antes do início.
4. No menu de cada sprint: **Editar**, **Concluir sprint** e **Excluir**.
5. Ao concluir, aparece o aviso "Sprint concluída" com o atalho **Ver troféus**. Sprints concluídas mantêm o botão **Troféus**.

#### Quadro da sprint (`/sprint-board`)

1. Cinco colunas: *A fazer*, *Fazendo*, *Testando*, *Impedida* e *Concluído*. **Arraste** o cartão para mudar o status, ou use o menu **Mover para** do cartão.
2. Ao soltar em *Concluído*, abre **Concluir tarefa**, que pede os minutos gastos (ex.: 90).
3. Se a tarefa depende de outra ainda aberta, ela não sai de *A fazer*. Aparece: "Esta tarefa depende de … ser concluída antes de iniciar."
4. A coluna *Concluído* tem filtro de período (*Toda a sprint*, *Últimos 7 dias*, *Hoje*) e mostra 15 por vez, com botão para carregar mais.
5. Quando a última tarefa é concluída, aparece "Sprint zerada!" com confete.
6. O lápis ao lado do título edita nome, objetivo e datas da sprint.
7. *(local)* Enquanto a sprint roda, o botão **Disputa** mostra quem levaria cada troféu se a sprint fechasse agora e quem vem logo atrás. O número ao lado indica quantos títulos você lidera.
8. **Filtro Pessoa** na barra acima do quadro (também no Roadmap, no Diário de atividades, no quadro de Bugs e no quadro Teste): *Todas*, *Eu*, *Sem responsável* ou uma pessoa da equipe. O filtro do período das *Concluídas* saiu de dentro da coluna e fica na mesma barra, à direita.
9. Atividades em *Testando* mostram a faixa **Parcialmente concluída 50%** (ver *Teste*, abaixo), e mover para *Testando* abre sempre a janela **Enviar para teste**, com as 4 perguntas para o QA e os minutos. Quem não é QA nem Admin não consegue arrastar de *Testando* para *Concluído*: aparece o aviso *Quem aprova é o QA. Acompanhe no card Teste.*
10. **Ordem**: para todos, cada coluna mostra primeiro a atividade que entrou nela por último (nas concluídas, a última concluída); **Urgente** continua no topo. O campo *Ordem* troca para *Mais antigas* ou *Importância*, e a escolha fica lembrada por pessoa no navegador. O rodapé do cartão mostra a data: *Desde 16/12* ou *Concluída 16/12* (passar o mouse mostra a hora).
11. **Minhas** (só em sprint da equipe, antes dos botões dos projetos): as suas atividades de todos os projetos da sprint no mesmo quadro, com o nome do projeto no cartão. Clicar num projeto volta para o quadro dele.

#### Criar e editar tarefas

**Nova tarefa** no quadro abre o formulário:

- **título** (3 a 160 caracteres) e **descrição** (até 2000);
- **imagem** opcional, anexada já na criação;
- **responsável**, **prioridade**, **dificuldade** e **tipo**;
- **status inicial**;
- **dependência**: uma tarefa do mesmo projeto que precisa ser concluída antes.

Clicar num cartão abre os **detalhes da tarefa**. Ali se edita tudo, e também ficam:

- projeto, prazo, tempo gasto (em minutos) e dependências;
- **anexos** (até 10 MB cada; imagens, PDF, TXT, CSV, ZIP, XLSX e DOCX);
- **histórico** de criação e trocas de status;
- **comentários** (até 2000 caracteres). Só o autor edita o próprio comentário, e só o autor ou um Admin apaga.

#### Diário de atividades (`/log`)

Para projetos do tipo *Diário de atividades*: demandas internas sem sprint, só um registro do tempo gasto.

1. Quatro colunas: *A fazer*, *Fazendo*, *Impedida* e *Feito*. O impedimento funciona como no quadro da sprint; na janela da atividade, *Sinalizar impedimento* e *Resolver impedimento* ficam ao lado do status. No topo aparece o tempo total do projeto (ex.: "12h 40min").
2. **Nova atividade**: "O que você fez / vai fazer?", detalhes opcionais, status e minutos gastos. Para *Feito* os minutos são obrigatórios.
3. Clique numa atividade para editar ou excluir.

Projetos de diário não aparecem no seletor de Sprints e Roadmap. Na Visão geral eles têm uma seção própria.

#### Roadmap (`/roadmap`)

O painel de desempenho de um projeto, de cima para baixo:

1. **Indicadores**: sprints executadas, tarefas concluídas, duração média e conclusão média das sprints, e o **Health Score**.
2. **Linha do tempo** das sprints. Clicar numa sprint abre o resumo dela ao lado.
3. **Velocidade**: tarefas concluídas por sprint, com média móvel de 3 sprints.
4. **Retrospectiva da última sprint**: taxa de conclusão contra a média, tarefas críticas resolvidas, distribuição das concluídas por tipo e por prioridade, e uma frase de leitura da sprint.
5. **Histórico de tarefas concluídas**, com busca por título e filtros por tipo, prioridade, período (30 ou 90 dias) e sprint, em páginas.
6. **Backlog do projeto** (tarefas sem sprint, com botão para adicionar) e **Próximos marcos** (sprints futuras).

**Health Score** é a taxa média de conclusão das 3 últimas sprints concluídas:

| Faixa | Rótulo |
| :-- | :-- |
| 80 ou mais | Saudável |
| 60 a 79 | Atenção |
| abaixo de 60 | Crítico |
| sem sprint concluída | Sem dados |

#### Visão geral (`/visao-geral`)

Comparativo entre os projetos que você enxerga.

1. Filtros de período (*Últimos 30 dias*, *Último trimestre*, *Último ano*, *Todo o período*), de status e de projetos.
2. Indicadores: projetos concluídos no período, tarefas concluídas, tempo médio de entrega, tempo gasto e Health Score médio. O seletor **Minutos | Horas** no topo escolhe como ver o tempo apontado (fica salvo no navegador de cada pessoa).
3. Gráfico de tempo gasto por projeto.
4. **Tabela comparativa**: projeto, status, tarefas, duração, tempo gasto e health. Ordena por coluna, exporta em CSV (com minutos e horas) e, ao clicar num projeto, abre o Roadmap dele.
5. **Projetos tipo diário**, à parte, com o tempo gasto de cada um.
6. **Histórico global de tarefas concluídas**.

#### Troféus da sprint

Ao concluir uma sprint (ou pelo botão **Troféus**), o SprintFlow entrega títulos bem-humorados calculados só a partir do que foi concluído. Cada título só aparece quando o critério faz sentido naquela sprint.

| Título | Quem leva |
| :-- | :-- |
| Imparável | Quem concluiu mais tarefas (mínimo 2). |
| Incansável | Quem somou mais minutos em tarefas concluídas (mínimo de 1 hora). Mostrado em horas e minutos. |
| Terror dos Chefões | Quem concluiu mais tarefas de prioridade alta ou crítica. |
| Indomável | Quem concluiu mais tarefas difíceis. |
| Abre-Caminhos | Quem concluiu mais tarefas que travavam outras. |
| Multiclasse | Quem entregou em 3 ou mais tipos (BE, FE, DB, N8N). |
| Necromante | Quem fechou a tarefa mais antiga, aberta havia 7 dias ou mais. |
| Fulminante | Quem fechou uma tarefa em até 4 horas depois de criada. |
| Vigia da Noite | A conclusão mais tarde, entre 22h e 4h59. |
| Sentinela da Aurora | A conclusão mais cedo, entre 5h e 7h59. |
| Ícone do Sextou | A conclusão mais tarde numa sexta, depois das 17h. |
| Alma de Plantão | Quem concluiu mais tarefas no fim de semana. |
| Chave de Ouro | Quem concluiu a tarefa que zerou a sprint. |
| Lenda dos Acréscimos | Quem fez a última entrega, se a sprint fechou com tarefas abertas. |

O crédito vai para o responsável da tarefa. Sem responsável, vai para quem a concluiu. Tarefas que já nasceram concluídas (como as que a IA registra) não contam para os títulos de tempo.

**Corrida da Inovação** (antes "Hall da Fama"). Em Projetos, acima dos cartões. As entregas do mês, de todos os projetos, viram pontos, e os pontos movem o personagem de cada um. Ninguém aperta nada: com a corrida aberta, ela se atualiza a cada minuto e o personagem avança sozinho. Todo mês recomeça do zero.

- **Pista.** Vista de cima. Todos correm o tempo inteiro, mas só avançam com pontos; o líder usa uma coroa. Ao abrir, cada um parte de onde estava na sua última visita. Clicar no nome abre o **extrato**, com a origem de cada ponto (aberto a todos).
- **Pódio.** Durante o mês é a parcial, com os personagens de frente. **Do dia 1 ao dia 7**, mostra a festa do mês que fechou: medalhas de ouro, prata e bronze, confete, e quem ficou fora do pódio comemorando embaixo. Nesses dias o Hall abre direto nele.
- **Títulos.** Oito por mês, sempre os mesmos. Cada cartão diz como ganhar, quem está na frente e onde você está; o **?** abre a regra completa e a classificação. Embaixo, quem levou no mês anterior.
- **Personagens.** Ficam em `public/corrida` (webp recortado das artes originais: `-frente` para o pódio e `-corrida`, com 8 quadros, para a pista), ligados à conta em `src/components/race/racers.ts`. Quem não tem um corre com o boneco padrão e a própria foto. Todos seguem o mesmo estilo retrô: cerca de 120 blocos de altura, poucos tons por cor e contorno preto em blocos; na pista, o corpo é desenhado em blocos de 1 ponto da tela. O canvas usa a resolução real da tela, então os blocos saem nítidos.
- **Loja (moedas e skins).** Quarta aba da corrida. No fechamento de cada mês, cada pessoa ganha moedas por uma **nota em três partes** (até 100 cada), medida em porcentagem do que estava com ela, não em quantidade: **Entrega** (atividades concluídas de tudo o que tinha prazo no mês; para o QA, testes feitos das atividades que entraram em teste, divididas entre os QAs; com menos de 5 itens vale no máximo 50; "registradas já prontas" contam até 4 por dia), **Qualidade** (no prazo, aprovada de primeira e, para quem testa, teste até o dia útil seguinte; sem nada para medir, acompanha a Entrega) e **Constância** (dias úteis com entrega, teste, cartão movido ou relógio; quem entrou no meio do mês conta a partir da entrada). **Bônus**: 100, 60 e 30 para o pódio e 20 por título. Os pontos zeram todo mês; as moedas não gastas passam para o mês seguinte. Quem chega depois de dezembro de 2026 ganha 40 moedas de boas-vindas; dezembro de 2026 é o primeiro mês que vira moeda (saldo de abertura).
  - **Fechamento:** quando um Admin abre a aba Loja depois da virada, o app calcula a nota do mês anterior (`src/lib/wallet.ts`, com os mesmos dados da corrida) e grava pela função `wallet_close_month`, que só aceita Admin, mês já encerrado e um fechamento por mês. Durante o mês, a loja mostra a previsão.
  - **Temporada:** cada skin tem a sua janela em `race_skins` (`opens_on` a `closes_on`, dias de Brasília). O normal é do primeiro ao último dia útil do mês (seg a sex); só a primeira temporada é mais longa, de 18/12/2026 a 31/01/2027. Depois some e nunca mais volta. Quem comprou fica com ela para sempre e troca quando quiser em **Minhas skins** (ou volta para a roupa original). Sem temporada no mês, a loja mostra a próxima como vitrine.
  - **Raridades e preços:** Comum 60, Raro 100, Épico 150, Lendário 220, Mítico 400. Primeira temporada (18/12/2026 a 31/01/2027): Chopper e Usopp (Comum), Nami (Raro), Franky, Robin e Brook (Épico), Zoro e Sanji (Lendário), Luffy (Mítico).
  - **Desenho:** `src/components/race/skins.ts`. A skin troca a roupa no pódio e na pista; o rosto é sempre o da pessoa (`<nome>-cabeca.webp`) e o cabelo dela muda de cor pela máscara `<nome>-cabelo.webp` (mesmo corte), com chapéu, franja, óculos e afins por cima. No boneco padrão, a foto entra no lugar da cabeça. Para uma temporada nova: inserir as skins em `race_skins` (por migration) e desenhar cada uma em `SKINS`.
  - **Banco:** `race_skins` (catálogo), `wallet_ledger` (extrato; o saldo é a soma), `wallet_months` (meses fechados com as notas), `skin_inventory` e `skin_equipped`. Ninguém grava direto: só pelas funções `wallet_buy` (confere temporada, janela e saldo, uma compra por vez), `wallet_equip`, `wallet_welcome` e `wallet_adjust` (estorno ou ajuste do Admin, com motivo no extrato). Sem a migration, a aba mostra "A loja de skins chega em breve".

| Atividade | Fácil ou sem dificuldade | Média | Difícil |
| :-- | :-- | :-- | :-- |
| Entregar | 10 | 20 | 40 |
| Testar a de outra pessoa (QA), aprovando ou reprovando | 15 | 20 | 30 |
| Registrar já pronta (nasceu concluída; até 4 por dia) | 5 | 10 | 20 |

A mais: **+10** aprovada de primeira no teste por outra pessoa · **+5** entregue até o prazo da tarefa ou, sem ele, até o fim da sprint · **+5** testada até o dia útil seguinte ao que entrou em *Testando*. Cada pessoa soma **até 80 pontos por dia**, o mesmo teto para quem desenvolve e para quem testa.

| Título | Como ganha | Mínimo |
| :-- | :-- | :-- |
| **Mira Certeira** | Maior % de atividades aprovadas de primeira | 3 aprovadas pelo QA |
| **Palavra Cumprida** | Maior % de entregas até o prazo ou o fim da sprint | 5 com prazo (as já prontas não entram) |
| **Guardião da Qualidade** | Mais atividades testadas até o dia útil seguinte | 3 testes |
| **Indomável** | Mais atividades difíceis entregues | 1 |
| **Caça-Bugs** | Mais bugs encontrados ou corrigidos (o mesmo conta uma vez) | 1 |
| **Constante** | Mais dias com alguma entrega ou teste | 3 dias |
| **Multiclasse** | Mais projetos e áreas diferentes | 3, somados |
| **Arrancada** | Quem mais cresceu em relação ao próprio mês anterior (média de pontos por dia com entrega) | 3 dias em cada mês |

Cada pessoa leva **até 2 títulos**; com o limite cheio, o título passa para quem vem logo atrás que tenha o mínimo. Empate: quem tem mais pontos na corrida. Regras em `src/lib/season-race.ts` e `src/lib/season-titles.ts`. Os troféus de dentro da sprint continuam com os critérios próprios.

Minutos não valem pontos. O resultado é calculado na hora, a partir das tarefas: ainda não fica gravado quando o mês fecha.

#### Backlog sem projeto (`/backlog-sem-projeto`) *(local)*

Para atividades que ainda não têm projeto (muitas vêm da reunião do planning). **Todo mundo vê** e todo mundo pode anotar um item em **Novo item** (título, descrição, responsável, tempo, prioridade, área). A lista é compacta: cada linha mostra só o título, a foto e o nome do responsável (*A definir* quando não tem) e a prioridade quando é Alta ou Urgente. A setinha (ou clicar na linha) abre a descrição, a área, a prioridade, a estimativa e de onde veio (*Veio do planning 07/12 a 11/12* ou *Anotado por X*); *Abrir todas / Fechar todas* no cabeçalho. No topo: busca (título, descrição ou pessoa, sem acento) e filtro **Todas / Minhas / A definir**. Na linha ficam **Mandar** e o menu ⋯ (*Criar projeto com ele*, *Editar*, *Excluir*). Marcando itens, a barra de ações aparece fixa embaixo da tela. Os itens **não são tarefas**: só ganham código (ex. PC-15) quando vão para um projeto.

- **Mandar para projeto** (na linha, ou marcando vários): lista com busca, só de projetos **ativos** de que você é dono ou membro (o Admin vê todos; concluídos, suspensos e os de apontamento ficam de fora, menos **Tarefas avulsas**). O item vira tarefa no **backlog** do projeto; se o responsável não é da equipe, entra nela (mesma regra do Finalizar planning).
- **Criar projeto com eles**: marque os itens, dê nome e descrição; você fica como dono e eles viram as primeiras tarefas do backlog.
- **Puxar para o planning** (só Admin, com um planning em preparação): os itens voltam como atividades novas; o projeto é escolhido lá.
- **Editar / Excluir**: quem anotou o item ou o Admin.
- **Puxar do Backlog sem projeto** (dentro de cada projeto: uma faixa fina embaixo do título da tela do projeto — *7 atividades esperando no Backlog sem projeto · Puxar para este projeto* — e um botão no quadro *Backlog do projeto* do Roadmap): mostra quantos itens estão esperando e some quando não há nenhum ou quando você não participa do projeto. Abre a lista com busca e caixinhas (a setinha abre a descrição); **Puxar N para este projeto** transforma os marcados em tarefas no backlog daquele projeto, com o código dele (mesma regra do Mandar para projeto).

#### Tarefas avulsas (card fixo em Projetos) *(local)*

Espaço do time para atividades únicas, que não têm nem vão ter projeto. Abre o mesmo quadro de um projeto de apontamento (*A fazer · Fazendo · Testando · Impedida · Feito*; a coluna *Testando* só existe aqui). **Toda conta ativa participa**, e quem entra depois é incluído sozinho. Os projetos de apontamento pessoais, como *Demandas internas*, continuam separados.

- **Puxar para cá**: traz itens do Backlog sem projeto. O que não tem responsável fica com quem puxou; o que já tem, continua com a pessoa.
- **Filtros**: Pessoa, **Só as minhas** e período das concluídas.
- **Testando**: funciona como nos projetos comuns (ver *Teste*, abaixo). Arrastar ou escolher *Testando* na janela abre as 4 perguntas, e nada é gravado antes das respostas. A atividade aparece no quadro **Teste**; aprovada, vai para *Feito*; reprovada, volta para *Fazendo* com o motivo no topo da janela. O card mostra quantas estão em teste. Regras em `src/lib/activity-log.ts`.
- **Quem altera**: o responsável, quem criou e o Admin. Para os outros a atividade abre só para leitura (o banco também recusa). Atividade sem responsável pode ser assumida por qualquer um.
- No banco é um projeto com `is_shared` (só existe um), que não pode ser excluído.

#### Bugs (card fixo em Projetos → `/bugs`) *(local)*

Toda atividade é **Tarefa** ou **Bug** (campo novo, separado da **Área** BE/FE/DB/N8N). Bugs têm o selo vermelho **Bug** (ícone de inseto) no quadro da sprint, no Roadmap (backlog e concluídas), em Minhas tarefas, na Minha semana e na Semana do time. No quadro da sprint, o botão **Só bugs (N)** mostra só os bugs. Na criação de tarefa há a escolha *Tarefa / Bug*; no detalhe, o seletor ao lado da área.

- **Registrar bug** (botão no quadro de Bugs): projeto onde o erro aconteceu (lista com busca; só projetos **ativos** — concluídos e suspensos não aparecem; só os de que você participa, Admin vê todos; projetos de apontamento não entram), *Qual foi o erro?*, situação — **Para corrigir** (primeira opção e já marcada; entra em A fazer, com quem vai corrigir ou *A definir*) ou **Já corrigi** (entra como concluído, pede o tempo gasto e quem corrigiu — padrão: você) —, *Detalhes* / *O que foi corrigido*, gravidade e área. Os botões Cancelar / Registrar ficam fixos no rodapé da janela. **Não pede sprint**: entra na sprint da semana (planning em andamento) se o projeto estiver nela; senão, na sprint em andamento do projeto; senão, no backlog do projeto. A mensagem diz onde entrou (ex. *Bug HP-42 registrado como corrigido na sprint "Semana 07/12 a 11/12"*). Quem corrige entra na equipe do projeto se ainda não estiver.
- **Card Bugs** (tela Projetos, aba Ativos): sempre o primeiro card, para todos, com o ícone de inseto em vermelho. Mostra quantos bugs estão abertos, impedidos e concluídos nos últimos 30 dias. Não tem menu de editar/excluir (não é um projeto de verdade). Não há item "Bugs" no menu lateral.
- **Quadro de Bugs** (`/bugs`, aberto pelo card): igual ao quadro de um projeto, com os bugs de **todos os projetos** nas colunas **A fazer · Corrigindo · Testando · Impedida · Concluído**. Cada cartão mostra código, projeto, título, quem corrige e gravidade. Arrastar muda o status: **Impedida** abre a janela de impedimento (de quem depende ou o que está impedindo; a pessoa marcada é avisada) e sair dela resolve; **Concluído** pede o tempo gasto. Barra de cima: projeto, período dos concluídos (*Concluídos: últimos 7/30/90 dias* ou *todos*; padrão 30 dias — os abertos aparecem sempre), busca (com x para limpar), *Limpar filtros* e o resumo *abertos · impedidos · concluídos*. Coluna vazia mostra *Nenhum bug aqui*; sem nenhum bug, aparece um aviso com o botão Registrar bug. A coluna Concluído carrega de 15 em 15. Só quem é do projeto do bug (ou Admin) move ou abre o cartão; os outros veem *Só leitura*.
- Assistentes de IA: o endpoint `dev-tasks-sync` aceita `"kind": "bug"` em cada tarefa.

#### Teste (QA) (card fixo em Projetos → `/teste`)

Tudo que um dev manda para *Testando*, de **todos os projetos**, passa pelo QA antes de ser concluído. Quem é QA é decidido pelo Admin, em Configurações › Usuários (coluna **QA**, `profiles.is_qa`); não há ninguém fixo.

- **Card Teste** (tela Projetos, aba Ativos): card fixo, para todos, com o ícone de frasco. Mostra quantas atividades estão para testar, em teste e reprovadas. Clicar abre o quadro.
- **Entrar em Testando.** Mover a atividade para *Testando* (quadro da sprint, Bugs, Tarefas avulsas ou detalhe da tarefa) abre **Enviar para teste**: 4 perguntas obrigatórias, com pelo menos 10 letras cada, e os minutos gastos. As perguntas (`src/lib/qa-brief.ts`): *O que foi feito?*, *Onde testar? Qual tela, relatório ou link?*, *Qual o passo a passo e o que deve acontecer?* e *O que merece atenção ou pode ter sido afetado?*. Depois de uma reprovação, as respostas anteriores voltam preenchidas, o motivo aparece no topo e a quarta vira *O que foi corrigido desde a reprovação?*. O QA lê tudo em **Como testar**, no cartão do quadro Teste e no detalhe da tarefa. Uma tarefa *Impedida* volta antes para *Fazendo* (resolvendo o impedimento) e daí é enviada. A atividade entra na fila (*Para testar*) e os QAs recebem o aviso *Para testar* (no sino e por e-mail). Sair de *Testando* tira a atividade da fila; o histórico fica.
- **Quadro Teste** (`/teste`), com quatro colunas: **Para testar** (a mais antiga primeiro), **Em teste**, **Reprovadas** e **Aprovadas** (só as dos últimos 30 dias; Reprovadas também mostra só as reprovadas nos últimos 30 dias). O cartão traz código, projeto, título, quem fez, gravidade, há quanto tempo espera e, nas reprovadas, o selo **Reprovada Nx**. Barra de cima: projeto, filtro **Pessoa**, busca e resumo das quatro colunas. O quadro recarrega sozinho ao voltar para ele.
- **Ordenar.** O seletor ao lado dos filtros muda a ordem das quatro colunas: *Ordem da fila* (padrão: para testar e em teste da mais antiga para a mais nova; reprovadas e aprovadas da mais nova para a mais antiga), *Mais recentes*, *Mais antigas*, *Mais importantes*, *Mais difíceis*, *Mais fáceis*, *Prazo mais próximo* e *Mais reprovadas*. Empates seguem a ordem da fila, e quem não tem dificuldade ou prazo fica no fim. A escolha de cada pessoa fica salva no navegador. O cartão mostra a importância, a dificuldade e o prazo.
- **Quem pode agir.** Só QA e Admin movem os cartões; os demais veem o quadro só para leitura.
- **Arrastar entre colunas** (regras em `qaMoveAction`, `src/lib/qa.ts`):

  | De → Para | O que acontece |
  | :-- | :-- |
  | Para testar → Em teste | Começa o teste (`qa_start_test`): você vira quem está testando. |
  | Em teste → Para testar | Desfaz o começo do teste (`qa_stop_test`). |
  | Para testar ou Em teste → Aprovadas | **Aprovar** (`qa_approve`): a atividade vira *Concluído*. |
  | Para testar ou Em teste → Reprovadas | **Reprovar** (`qa_reject`): pede o motivo; a atividade volta para *Fazendo*. |
  | Aprovadas → Reprovadas | Reabre (`qa_reopen`), com motivo, até 30 dias depois da aprovação. |
  | Reprovadas → qualquer | Não pode: quem devolve para teste é o dev, depois de corrigir (movendo para *Testando* de novo). |
  | Aprovadas → outras | Não pode: para reabrir, arraste para *Reprovadas*. |

  Arrastos proibidos mostram um aviso explicando o porquê; também há botões Aprovar e Reprovar no cartão.
- **Reprovar.** O motivo é obrigatório. A atividade volta para *Fazendo* com quem fez, ganha o contador **Reprovada Nx** e, no detalhe, a faixa **Reprovada no teste** com o motivo, quem reprovou e quando. O responsável recebe o aviso *Reprovada no teste*.
- **Aprovar.** A atividade vira *Concluído* e o responsável recebe *Aprovada no teste*. Quem faz a ação (o QA) não é avisado. Na Corrida da Inovação e nos troféus, o crédito vai para quem **fez** a atividade, não para o QA que aprovou.
- **Testando vale meio ponto.** Nas barras de progresso (cartões de projeto e de sprint, Sprints da equipe, Minhas tarefas) uma atividade em *Testando* conta 50% e uma concluída, 100%. A barra mostra o trecho "em teste" em tom mais claro (`TestingProgressBar`). Cada atividade em *Testando* leva a faixa ou o selo **Parcialmente concluída 50%** (`PartialDoneBadge`) no quadro da sprint, no detalhe da tarefa e em Minhas tarefas.
- **Abrir e voltar.** Clicar numa atividade do quadro Teste abre o detalhe dela no projeto com o parâmetro `?voltar=/teste` (`src/hooks/useReturnTo.ts`); fechar o detalhe volta para o quadro Teste. Só aceita rotas internas.
- O QA enxerga as atividades que já passaram pelo teste mesmo sem ser membro do projeto.

#### Semana do time (botão flutuante) *(local)*

Botão no canto de baixo, à direita, em todas as telas e para **todo mundo** (menos na tela do Planning): círculo de progresso + *Semana do time* + concluídas/total (ex. 3/12). Abre um painel lateral (tela cheia no celular) com **todas as atividades do planning da semana de hoje**:

- No topo: a semana e a situação (*Em andamento*, *Em preparação* ou *Fechada*), a barra de progresso geral (as horas apontadas × planejadas aparecem ao passar o mouse) e o objetivo da semana.
- **Os números são o filtro**: *A fazer*, *Fazendo*, *Testando*, *Impedidas* e *Concluídas*. Clicar mostra só aquela situação; clicar de novo volta a mostrar tudo. Há também busca por título, código, projeto ou pessoa, e agrupamento **por pessoa** ou **por projeto**.
- **Cada pessoa (ou projeto) começa fechada**, com o que está fazendo agora, o avanço (*7 de 24*) e a barra. Só o seu grupo vem aberto, e em primeiro. Com filtro ou busca, todos abrem.
- Dentro do grupo, uma linha por tarefa: bolinha com a cor da situação, título e código. Na visão por pessoa, o nome do projeto aparece uma vez só, acima das tarefas dele. Situação, projeto (ou responsável) e tempo aparecem ao passar o mouse. As concluídas ficam guardadas em *Ver N concluídas*.
- Quem é do projeto (ou Admin) clica e abre a tarefa no Roadmap; quem não é vê a linha com cadeado (só leitura).
- Setas ‹ › para ver as semanas anteriores (fechadas).
- **Sempre a semana de hoje** (horário de Brasília): se o planning dela ainda está em preparação, aparecem as atividades que vão entrar (as já existentes com o status real; as novas marcadas *nova*, sem código). Sem planning na semana, mostra o planning em andamento mais recente.
- Só o básico aparece para todos (código, título, status, responsável, projeto, prioridade, tempos); descrição, comentários e anexos continuam só para quem é do projeto. Atualiza a cada minuto com o painel aberto.

**Reações.** Ao lado de cada colega, na semana de hoje e na visão por pessoa, a carinha abre 12 emojis em três grupos:

| Grupo | Emojis | Quem vê |
| :-- | :-- | :-- |
| Mandou bem | 👏 🔥 🚀 🏆 | Todos: ficam ao lado do nome da pessoa durante a semana, com quem mandou ao passar o mouse. |
| Cobrança | 😡 ⏰ 👀 🐢 | Só quem recebe. |
| Zoeira | 😂 🍅 💤 🤡 | Só quem recebe. |

- Quem recebe vê um número no botão *Semana do time*. Ao abrir o painel, o emoji toma a tela inteira por cerca de 3 segundos, com o nome de quem mandou; depois fica uma faixa com *Ver de novo*. Cada reação toca uma vez, e várias juntas viram uma animação só. Reação não vista some depois de 7 dias.
- Nada é anônimo. O limite é de **5 por dia para cada colega**, e não dá para reagir a si mesmo.
- Quem não quiser receber desliga em **Meu perfil › Receber reações do time**: a carinha some para os colegas.
- Quem pede menos movimento no computador ou celular vê só o emoji do meio, sem os que atravessam a tela.

#### Automação IA (`/automacao-ia`)

Tela de instruções para ligar o assistente de IA (Claude Code, Cursor etc.) ao SprintFlow:

1. **Peça a API key a um Admin.** Ela não aparece na tela.
2. **Endpoint**: URL e exemplo de chamada `curl`.
3. **Prompt pronto** para colar nas instruções do assistente.
4. **Valores aceitos** para status, prioridade, tipo e dificuldade.

No Windows/Git Bash, mande o JSON por arquivo (`--data-binary @arquivo.json`), porque o `-d` com o JSON na linha de comando estraga os acentos.

O funcionamento do endpoint está em 3.7.

### 2.2 DONO DO PROJETO

O dono faz tudo o que está em 2.1. O que é só dele:

#### 1. Criar o projeto

1. Em Projetos, **Novo projeto**.
2. Informe nome (2 a 120 caracteres) e descrição.
3. Escolha o tipo:
   - **Padrão** — sprints e quadro kanban;
   - **Diário de atividades** — sem sprints, só registro cronológico do tempo gasto.

   O tipo não muda depois pela tela.
4. Monte a **equipe** (opcional): busque colegas por e-mail, com pelo menos 2 letras.

#### 2. Manter o projeto

No menu **⋮** do cartão:

- **Editar projeto** — janela com as abas **Projeto** (nome e descrição), **Equipe** (uma pessoa por linha, busca por nome ou e-mail) e, para o Admin, **Resumo para o dono**. Um único *Salvar* grava tudo (`EditProjectDialog`);
- **Marcar como concluído**, **Suspender projeto** ou **Reativar projeto**;
- **Excluir projeto**.

Qualquer membro consegue editar nome, descrição e situação do projeto. **Mudar a equipe e excluir o projeto** só o dono e o Admin conseguem.

> Excluir o projeto apaga junto as sprints, tarefas, comentários e anexos dele. Não há desfazer.

### 2.3 ADMIN

Menu: tudo do Membro, mais **Usuários**. O Admin vê e edita todos os projetos, sprints e tarefas, mesmo sem estar na equipe.

#### 1. Usuários (`/admin`)

O botão **Novo usuário** (no topo da tela) cria a conta já **confirmada**, sem depender de e-mail: informe o e-mail, uma senha de no mínimo 6 caracteres e, se quiser, o perfil *Administrador*. A criação é feita pela edge function `admin-users` (ação `create_user`, só Admin); e-mail repetido, inválido, de conta aposentada (`old_…`) ou senha fraca voltam como mensagem clara. A tela de login não tem mais o *Criar conta* (diz "Não tem acesso? Fale com um administrador."): contas novas nascem por aqui.

A tabela lista todas as contas com e-mail, perfil, QA, status, jornada e data de criação. Em cada linha:

- **Perfil** — *Administrador* ou *Usuário*;
- **QA** — chave que marca a pessoa como QA: ela passa a receber as atividades em *Testando* e a poder aprovar ou reprovar (ver *Teste*, em 2.1). Pode haver mais de um QA; sem nenhum QA ativo, os avisos vão para os Admins;
- **Jornada** — horas disponíveis da pessoa, usadas na carga da semana do Planning: mostra o total da semana (ex.: **40h por semana**) e, embaixo, "8h/dia · seg a sex". Clicar abre a janela **Jornada**: horas por dia (atalhos 4h, 6h, 8h ou digitar — número sozinho é hora: "7,5" ou "7h30"), dias de trabalho (seg a dom) e o total da semana calculado na hora. Padrão de quem já existia: 8h, segunda a sexta. Vale também na sua própria linha;
- **Ativar / desativar** — desativar bloqueia o login na hora;
- **Excluir** — apaga a conta, depois de confirmar. O que a pessoa criou (tarefas, sprints, projetos, comentários, anexos) **não some**: passa para a conta de quem excluiu (antes, apagar a conta apagava junto tudo o que ela tinha criado). Não dá para excluir a própria conta. Se a pessoa só saiu do time, prefira **desativar**.

Na sua própria linha não há ações, só a etiqueta *Você*.

**Primeiro Admin.** Sem nenhum Admin, ninguém consegue dar o perfil pela tela. Rode no SQL Editor do Supabase, com a pessoa já cadastrada:

```sql
select public.bootstrap_admin_by_email('pessoa@hubvision.com.br');
```

#### Planning semanal (`/planning`) *(local)*

Ritual de toda semana (por padrão segunda a sexta; as datas podem ser editadas), só para o Admin. Aparece no menu logo depois de *Projetos*.

1. **Iniciar planning**: escolha a semana e marque feriados ou dias sem trabalho. A **semana atual só aparece na segunda e na terça**; da quarta em diante a lista começa na próxima semana (o padrão é a próxima, ou a atual se hoje for segunda). Em vez de uma semana pronta, dá para escolher **a data de início e a de fim** (de 1 dia a 6 semanas, a partir da segunda desta semana). Só um planning em preparação por vez, e **dois plannings nunca cobrem o mesmo dia** (a tela avisa qual planning já ocupa o período). Os **feriados e dias sem trabalho são datas do calendário** (um botão por dia útil entre o início e o fim, ex.: *Seg 08/12*), não mais dias da semana. Escolha também os **participantes**: já vêm marcados os do planning anterior, com as horas de cada um e o total embaixo. As atividades vão só para eles (seletor de responsável, carga e sugestões da IA), e as **horas do planning são a soma das horas deles** (jornada x dias úteis, menos folgas). Para mudar depois, use *Editar participantes* no planning ou *Participantes* no histórico, se ele já estiver em andamento; ao tirar alguém com atividades em aberto, o sistema pergunta para quem passar (o que já foi concluído fica com quem fez). Planning sem participantes escolhidos vale para o time todo, como antes.
2. No topo ficam a semana, o **objetivo da semana** (vira o objetivo da sprint), os feriados (dá para mudar) e os botões **Trocar semana** (passa o planning em preparação para outra semana livre; atividades, transcrição, pauta e feriados ficam; as pendências da semana anterior são recalculadas), **Editar datas** (muda o início e o fim de **qualquer** planning, em preparação, em andamento ou fechado, também pelo histórico; a sprint da semana acompanha as novas datas e o título, a "semana anterior" deste planning e do seguinte é recalculada e, em preparação, a lista de pendências é refeita; as horas de cada pessoa passam a ser contadas pelos dias de trabalho dela dentro do intervalo, menos os feriados), **Excluir planning** (some só com os rascunhos; nenhuma tarefa é mexida) e **Finalizar planning**. Se o planning é de uma semana que já está acabando, aparece o aviso *"Este planning já está acabando"*, sugerindo Trocar semana ou Editar datas. Tudo fica salvo enquanto você monta.
3. **Reunião** (primeira aba), só para o Admin: a reunião é **dividida por projeto** (a pauta). No topo, *Pauta da reunião* com **+ Adicionar projeto à pauta** (na ordem da conversa; ⋯ sobe/desce e *Tirar da pauta* enquanto o projeto não tem nada) e o botão da IA. Cada projeto vira um cartão numerado, e no fim fica sempre **Assuntos gerais**. Cada cartão junta **partes** da transcrição: **Gravar** (pelo microfone, na hora), *Arquivo de gravação*, *Arquivo de texto* (.txt, .vtt ou .docx), *Planilha* (.xlsx ou .csv, ver abaixo) ou *Colar texto*; uma parte nova **não apaga** as outras. **Gravar** abre o gravador do SprintFlow (Chrome ou Edge): a opção *Incluir o som da aba do Meet* grava também quem está online (o navegador pede a aba; com fone de ouvido para não repetir as falas). Enquanto grava, uma **barra fixa no topo** mostra o projeto, o tempo e o volume, com *Pausar*, **Próximo: <projeto seguinte da pauta>** (fecha a gravação atual e já abre a próxima, sem parar o microfone; depois do último projeto vêm os Assuntos gerais) e *Encerrar*; em outro cartão, *Gravar este agora* passa a gravação para ele. A cada **5 minutos** o pedaço (com **2 s repetidos** do anterior, para não cortar palavra) é comprimido, guardado no computador (IndexedDB) e enviado; a transcrição já começa no servidor durante a reunião. Sem internet, os pedaços esperam guardados e sobem sozinhos; se a página fechar, a aba Reunião oferece *Enviar agora* os pedaços guardados, e o cartão mostra *Gravação parada* com *Transcrever o que chegou*. Avisos: 30 s sem som, aba do Meet que parou de ser compartilhada, microfone desconectado e fechar a página com gravação ou envio pendente. A tela fica acesa enquanto grava, e fora do planning um aviso no canto mostra a gravação em andamento. O cartão mostra o estado (*Sem conversa*, *Enviando*, *Envio parado*, *Transcrevendo*, *Esperando a IA*, *IA lendo*, *Pronto*, *Erro*), *Ver transcrição* (busca sem acento, com destaque, e lixeira por parte) e *Gerar atividades de novo*. A **gravação** recebe o vídeo do Meet (MP4/MOV) ou um áudio (M4A, MP3, WAV) de qualquer tamanho, no Chrome ou Edge: o navegador lê **só o áudio**, passa para 16 kHz, comprime em Opus (24 kbit/s, ~0,9 MB a cada 5 min) e sobe em **pedaços de 5 minutos** para o bucket privado `planning-audio`; escolher **o mesmo arquivo** continua de onde parou. A fila é transcrita **no servidor a cada minuto** (pode fechar a página); com erro (3 tentativas por pedaço) mostra o motivo e *Tentar de novo*. Pronta, a gravação vira **uma parte nova do projeto** (com o horário em cada trecho) e o áudio é apagado. Com a IA ligada, **30 s depois** que a transcrição de um projeto muda (e sem gravação dele ainda subindo), a IA **lê só aquele projeto** e sugere as atividades dele; um aviso aparece quando termina. Com a IA desligada, nada é lido e os pedaços esperam na fila.
   - **Configuração da IA**, parte **2. Montar as atividades**: fornecedor (**O mesmo da transcrição** — padrão —, OpenAI, Google, **Claude (Anthropic)** ou Compatível com OpenAI), modelo (vazio = padrão: `gpt-4.1-mini`, `gemini-3.5-flash-lite` ou `claude-opus-5-5`; atalhos para os outros) e **chave própria opcional** (sem ela, usa a chave da transcrição quando o fornecedor é o mesmo). A linha *"Vai usar: …"* mostra o que vale de fato. Um modelo só de transcrição (ex. `gemini-3.5-transcribe`) não serve aqui: a tela avisa em vermelho e não deixa salvar. *Testar esta parte* faz um pedido pequeno com o que está salvo.
   - **Configuração da IA** (botão ✨ no topo do planning ou no cartão da gravação): liga/desliga (começa desligada e só liga com chave salva), fornecedor (**OpenAI**, **Google Gemini** ou **Compatível com OpenAI** com endereço próprio), modelo (atalhos: `whisper-1` com horário por fala, `gpt-4o-mini-transcribe`, `gpt-4o-transcribe`; no Google, **`gemini-3.5-transcribe`** — recomendado, recebe o idioma pt-BR e os nomes dos projetos e das pessoas como vocabulário — e `gemini-3.5-flash-lite`). O `gemini-2.5-flash` não é mais liberado para contas novas do Google; o `gemini-3.5-flash` funciona, mas demorou mais de 110 s num teste mínimo, chave (guardada no cofre do Supabase; a tela só mostra o final, ex. ••••1234; *Remover chave*) e *Testar conexão e ver modelos* (mostra a lista de modelos liberados para a chave, clicável, sem gastar transcrição). Os erros do fornecedor aparecem em frase curta (*"O Google recusou a chave…"*, *"…não liberou este modelo…"*, *"A IA demorou demais…"*) por `src/lib/ai-errors.ts`.
   - **Atividades pela IA** (automático por projeto, ou *Gerar atividades de novo* no cartão): a IA lê a conversa do projeto **em partes de ~30 min de conversa** (no servidor, a cada minuto; pode fechar a página), depois junta tudo e tira as repetidas. Recebe a transcrição, os projetos ativos, as pessoas ativas (nome e apelido do e-mail) os títulos que já estão no planning (para não repetir) e **de qual projeto é a conversa**: a atividade fica nesse projeto, a não ser que outro seja citado (aí vem a observação *"Falado na pauta do X"*). As sugestões entram em **Atividades** com o selo **Sugerida pela IA**, o **trecho e o horário** da conversa de onde saíram e, quando não deu para casar um nome, uma observação (*"Responsável citado: Pedrinho"*, *"Projeto citado: X"*) — projeto e pessoa são escolhidos pelo SprintFlow entre os que existem, nunca inventados; na dúvida ficam *a definir*. Tempo só quando foi falado. **Gerar de novo** troca só as sugestões ainda não revisadas **daquele projeto**.
   - **Planilha como fonte da IA** (*Adicionar parte › Planilha*, em cada cartão da pauta; só com o planning **em preparação**): para atividades que já vêm planejadas numa planilha em vez de numa conversa. Aceita `.xlsx` e `.csv` (até 20 MB e 2000 linhas; sem biblioteca, o arquivo é lido no navegador por `src/lib/spreadsheet.ts`). **Uma linha = uma atividade.** A janela (`SpreadsheetImportDialog`) acha as colunas pelo nome do cabeçalho (*Pessoa/Responsável*, *Projeto*, *Atividade/Tarefa*, *Tempo/Horas*, *Prioridade*, *Tipo*, *Detalhes*), mostra as que encontrou e o número de linhas, avisa quando faltam pessoa, projeto ou tempo, ou quando há linhas de outros projetos que não o do cartão, e reconhece se o tempo está em horas ou em minutos. Ao enviar, a planilha vira uma **parte de texto** do cartão e a IA lê como lê uma transcrição, gerando uma atividade por linha com o selo *Sugerida pela IA* (projeto e pessoa continuam sendo escolhidos entre os que existem).
   - **Resumo e decisões** (em cada cartão com transcrição): na mesma leitura das atividades, a IA escreve um **resumo** do que foi conversado sobre o projeto (2 a 5 frases) e a lista de **decisões**. *Editar* (ou *Escrever*, se ainda não há) muda os dois; as decisões são uma por linha. A versão editada **vale mesmo se a IA ler de novo**: aí aparece *"A IA leu de novo e tem um resumo novo"* com *Ver o novo* e **Usar o novo**. Reuniões lidas antes desta versão não têm resumo: use *Gerar atividades de novo* ou escreva.
   - **Revisar**: cada sugestão começa *a revisar* (bloqueia o Finalizar). ✓ confirma uma; **Confirmar todas** confirma o lote; **mudar responsável, projeto, tempo, prioridade ou título** (na linha, em lote ou na janela de edição) também conta como revisada; *Só da IA* filtra. Quando a IA termina um projeto, o aviso traz o botão **Abrir**, que leva para a aba Atividades.
4. **PDF da ata** (botão no topo do planning e *Ata* em cada linha do histórico): mesmo visual do relatório semanal (faixa azul-marinho, marca Hubvision). Traz semana, situação, quatro números (tarefas, pessoas, projetos, horas estimadas), objetivo e feriados, o **resumo da reunião** (caixinha *Incluir resumo e decisões*, já marcada: resumo e decisões de cada projeto na ordem da pauta, Assuntos gerais no fim; vale a versão editada), **tarefas por pessoa** com a barra de carga (verde/amarela/vermelha), as sem responsável e as pendências que voltaram ao backlog. A caixinha *Incluir a transcrição completa* (desmarcada) coloca o texto da reunião no fim, projeto por projeto, na ordem da pauta. Em preparação, o PDF sai como rascunho. O Admin baixa e compartilha.
5. **Atividades** — a **mesa de revisão**: tudo o que a IA sugeriu e o que foi criado ou puxado, **agrupado por projeto na ordem da pauta** (depois os projetos fora da pauta e, por último, *Projeto a definir*). Cada grupo mostra quantas atividades tem, o **total de horas**, quantas estão sem tempo e quantas ainda têm algo a resolver; dá para recolher o grupo.
   - **Na própria linha**: clicar no título muda o título (tarefas que já existem abrem a janela); os botões de **responsável** (com a carga de cada pessoa ao lado do nome, ex. *12h/40h*), **tempo** (atalhos 30 min, 1h, 2h, 4h, 8h ou digitado: 90, 1h30, 4h) e **prioridade** mudam na hora; sem projeto aparece *Projeto a definir* para escolher. O trecho da conversa abre inteiro com um clique. ✏️ abre a janela completa; 🗑️ exclui (o aviso tem **Desfazer**).
   - **Em lote**: marque as caixas (a do grupo marca todas dele; **Shift + clique** marca um intervalo) e use a **barra de baixo**: *Responsável*, *Projeto*, *Tempo*, *Prioridade*, *Confirmar N* (sugestões da IA) e *Excluir* (pede confirmação e também tem Desfazer). Tarefa que já existe (backlog ou semana anterior) não muda de projeto nem de título. *Esc* limpa a seleção.
   - **Carga da semana** (ao lado no computador; no celular, recolhida acima da lista): cada pessoa com a barra verde/amarela/vermelha e *"9h de 40h"*, atualizando enquanto você distribui (conta também as pendências da semana anterior); *Responsável a definir* com o número; *Ver N sem atividade* mostra quem está livre. Clicar numa pessoa mostra só as atividades dela.
   - **Parecidas**: quando uma atividade nova parece uma tarefa que já existe — pelo **código** citado (ex. *"é a HPT-8"*, de qualquer projeto) ou pelas **palavras do título** (no mesmo projeto, sem contar palavras genéricas como *ajustar*, *criar*, *tela*) —, ou outra atividade deste planning (o mesmo assunto falado em dois projetos), aparece uma **linha amarela** (*"Parece a HPT-8 '…', que está no backlog"*) e um aviso no topo com o número. Tarefa do backlog: **Usar a existente** (a atividade vira a tarefa, puxada para a semana, com o título e o projeto dela; responsável e tempo escolhidos aqui valem). Tarefa já neste planning, em outra sprint aberta, ou outra atividade: **Excluir esta** (tem Desfazer). Em todos: **É outra** para de avisar. A IA nunca junta sozinha; a comparação é feita na tela, sem IA, e é rígida para não incomodar.
   - **Sem projeto**: o grupo *Projeto a definir* tem o botão **Mandar para o Backlog sem projeto** — as atividades novas sem projeto saem do planning (não travam mais o Finalizar) e ficam na página *Backlog sem projeto*, de onde voltam para um projeto ou para o planning.
   - *Nova atividade* (título, descrição, projeto, responsável, tempo estimado em minutos, prioridade e tipo) e *Puxar do backlog* (escolhe o projeto e marca as tarefas abertas sem sprint). O responsável pode ser **qualquer pessoa ativa da plataforma**: a lista mostra primeiro quem é *Do projeto* e depois *Outras pessoas*. Quem não é do projeto ganha o selo azul *"entra no projeto ao finalizar"* e **entra na equipe do projeto quando o planning é finalizado** (antes disso, nada muda: apagar o rascunho não dá acesso a ninguém). Atividade sem título, projeto ou responsável fica em amarelo, como *a definir*; *Só a definir* filtra essas, e a busca procura também no trecho da conversa.
6. **Semana anterior**: as tarefas não concluídas da sprint do planning anterior, por pessoa, com o status de agora. Cada uma vai para **Esta semana** (padrão) ou **Backlog**; dá para mudar todas de uma vez e editar responsável, tempo e prioridade das que ficam.
7. **Revisão por pessoa**: uma coluna por pessoa com a barra **"18h de 32h"** — verde até 80%, amarela até 100%, vermelha acima. As horas são a jornada de *Usuários* menos os feriados; o botão *Horas* muda só para esta semana (férias, folga). Atividades sem tempo estimado não entram na soma (a coluna avisa). Uma coluna separada junta as atividades sem responsável, e o topo lista as pessoas ativas da plataforma que ficaram sem atividade (clicar cria uma atividade para a pessoa).
8. **Finalizar planning**: mostra o resumo (novas, puxadas do backlog, pendências que vêm, pendências que voltam ao backlog, total de horas), bloqueia se houver atividade a definir, mostra quem **entra em quais projetos** (*Bia Costa → HoraPoint*), avisa quem passou das horas e quais projetos ainda têm sprint própria aberta na semana (as tarefas delas ficam onde estão). Ao confirmar, de uma vez só: cria a sprint **"Semana 07/12 a 11/12"** (o título usa as datas reais do planning; sprint da equipe com todos os projetos envolvidos), cria as tarefas novas em *A fazer*, puxa as do backlog, **fecha a semana anterior** (as pendências escolhidas vêm para a nova semana e o resto volta para o backlog), registra tudo em Movimentações e manda para cada pessoa o aviso **"Sua semana: N tarefas, ~Xh"** no sino e por e-mail.
9. **Selo da origem** (quadro, Minhas tarefas, Teste, backlog do projeto, detalhe e tela do Gestor): **Planejada** = veio do planning, mesmo as que foram para o *Backlog sem projeto* e só depois ganharam projeto; **Não planejada** = criada depois de finalizar, com o dia em que nasceu (inclusive as da Automação IA); as que já existiam ficam sem selo no quadro e aparecem como **Antes do planning** no Gestor e no detalhe. Passar o mouse mostra data, hora e quem criou. Pendência puxada da semana anterior vira planejada. Só o **Admin** corrige, no detalhe da tarefa (linha *Planning*), e fica registrado quem corrigiu e quando.
10. **Pedidos do gestor** (tela do Gestor, botão *Novo pedido*): o gestor cola um texto ou envia planilha (.xlsx, .csv), Word (.docx), PDF com texto ou .txt; a IA separa em atividades e a tela sugere projeto, pessoa e importância, com o motivo. A pessoa é a que o pedido cita; senão, na equipe do projeto, quem mais fez tarefas parecidas; senão, quem tem menos atividades abertas. Sem projeto claro, aviso amarelo e *Backlog sem projeto*. Ele revisa tudo, desmarca o que não quer e escolhe **Agora, na sprint atual** (entra como não planejada e avisa a pessoa; *Urgente* vai para o topo) ou **No próximo planning** (não conta na sprint atual e ninguém é avisado). O rascunho fica guardado no navegador. Na aba *Atividades* do planning em preparação, a faixa **pedidos do gestor** traz os guardados; ao finalizar, viram planejados. Em todas as telas aparece o selo **Pedido do gestor**.
11. **Histórico de plannings**: cada semana finalizada com situação (*Em andamento* / *Fechada*), % concluído e quantas tarefas não planejadas; *Ver sprint* abre o detalhe.

#### 2. Métricas e relatórios automáticos *(local)*

Na tela **Métricas** todos veem o ritmo da equipe nos projetos de que participam. O período pode ser *Últimos 7*, *30* ou *90 dias*.

- Indicadores:
  - tarefas concluídas, comparadas com o período anterior;
  - tempo apontado nas tarefas concluídas, em minutos ou horas conforme o seletor **Minutos | Horas** do topo (salvo no navegador de cada pessoa);
  - tarefas em andamento agora (fazendo e testando);
  - tarefas atrasadas agora (prazo vencido e não concluídas);
  - tempo médio da criação à conclusão, em dias.
- Gráfico de **entregas por dia**, com o tempo apontado.
- Tabela **por pessoa**: concluídas, tempo apontado, em andamento e atrasadas.

A data de conclusão vem do histórico de atividades. Por isso, editar o título de uma tarefa antiga não a faz contar como entrega nova.

Só o Admin vê a seção **Relatórios automáticos**, hoje em Configurações › **Disparos** (`/configuracoes/disparos`; a antiga aba de Métricas redireciona para lá), numa lista de quatro linhas: **Resumo diário**, **Relatório semanal**, **Resumo para os donos** e **E-mail dos avisos**. Cada linha mostra para onde vai, quando sai, o botão *Configurar* e a chave de ligar, que **vale na hora**; se falta algo para o envio sair, ela não liga e abre a configuração. Os dois relatórios de WhatsApp:

| Relatório | Canal | Conteúdo | Padrão |
| :-- | :-- | :-- | :-- |
| **Resumo diário** | WhatsApp, no privado de cada gestor | No topo, o **andamento do planning** atual (só as planejadas, com a mesma conta da tela do Gestor, incluindo as que estão no Backlog sem projeto). Visão geral (concluídas, em andamento, atrasadas e **Horas das tarefas concluídas**, ex.: "7h 30min") e, por pessoa, quantas concluiu com o tempo e as listas **Impedida** (com o motivo e há quantos dias), **Em andamento** e **Atrasada**, com marcadores "•" e sem emojis. As concluídas entram só na contagem. Mais de 4 tarefas por lista viram "e mais N tarefas". **Atrasadas** não incluem as impedidas nem as do backlog (sem sprint). As atividades em *Testando* saem todas numa seção à parte, **Em teste (QA)**, por projeto, com a pessoa e há quanto tempo cada uma está em teste, e não como "em andamento". Só entram atividades abertas de **projetos ativos** (concluído ou suspenso sai; o que foi concluído no dia continua contando). O que está em *Fazendo* com a **sprint vencida** ou **há 3 dias ou mais sem mudar de situação** não sai como "em andamento": vira a linha **A confirmar** da pessoa, só com a quantidade. Tarefa cujo responsável foi desativado fica em **Sem responsável ativo**. O crédito da conclusão vai para quem **fez** (o responsável), não para quem aprovou no teste. | 18h, de segunda a sexta |
| **Relatório semanal** | WhatsApp, no grupo geral | Um **PDF de acompanhamento do Time Inovação** (A4, marca da Hubvision), com uma legenda curta, escrito para quem não é técnico. No topo: entregas da semana, projetos que avançaram e entregas da semana anterior. Depois, **todos os projetos com entrega na semana** (sem movimento, não aparece): uma frase simples, a barra do **projeto inteiro** com o ganho da semana em azul forte, o %, as entregas e o que falta, com a previsão pelo ritmo das últimas 4 semanas (só com entregas em pelo menos 2 delas e até 12 semanas). Projetos sem nada pendente vão para *Tudo entregue*. Demandas internas mostra só as entregas. *Testando* vale metade no %. Sem nomes e sem lista de tarefas. Uma versão em texto fica no histórico e serve de reserva. | 18h, sexta |

A *Mensagem personalizada* saiu da tela em 15/12/2026, por falta de uso; o tipo `custom` continua no banco e na função, desligado.

Em *Configurar* (`ReportSettingsDialog`):

1. Escolha o **horário** e os **dias** (fuso de Brasília).
2. Informe o **WhatsApp dos gestores** (diário; um número por linha, com DDD, por exemplo `(11) 99999-0000`; o `55` entra sozinho) ou, em **Avançado**, o **grupo do WhatsApp** (semanal; o id que termina em `@g.us`).
3. Ainda em **Avançado**, informe o **webhook do n8n** e o **segredo**, enviado no header `x-sprintflow-secret`.
4. **Prévia** mostra o conteúdo sem enviar. **Enviar agora** manda na hora, depois de confirmar. **Salvar** grava a configuração.

O **resumo diário** conta das **6h às 18h do mesmo dia** e recomeça do zero no dia seguinte; por isso o horário de envio só pode ser 18h ou mais tarde. O que foi concluído fora desse intervalo (desde as 18h do último dia de envio) sai numa linha à parte, sem entrar na soma. A Prévia antes das 18h mostra o dia parcial.

O **relatório semanal** vai de sexta 18h a sexta 18h (o dia e a hora de envio configurados). Depois do fechamento, a tela continua mostrando a semana fechada até segunda às 6h.

Ainda na tela:

- **Projetos no relatório** (semanal) — entram sozinhos todos os projetos com entrega na semana; em *Escolher* dá para esconder algum do grupo (`projects.hide_from_weekly`).
- **Revisar textos** (semanal, direto na linha) — uma frase por projeto e um texto complementar opcional. *Escrever com a IA* sugere as frases com a IA de "Montar as atividades"; só vai para o PDF o que o Admin salvar. Os textos valem só para aquela semana (`report_settings.weekly_content`); sem frase, o projeto sai só com os números.
- **Prévia** no semanal mostra o PDF como vai sair, com o botão *Baixar PDF* e a legenda do WhatsApp. O histórico guarda só o texto, não o PDF.
- **Como ligar no n8n** (em Avançado) — passo a passo e exemplo do que chega no webhook.
- **Últimos envios** (`SendHistory`) — um histórico só, do mais novo para o mais antigo, com filtro por tipo e *Mostrar mais*. Cada envio tem status *Enviado*, *Teste*, *Falhou* ou *Pulado*, e *Ver* abre o conteúdo. Semanal sem nenhuma entrega na semana é pulado, sem mandar nada ao grupo.

**Resumo diário para o dono do projeto (e-mail).** Para cada projeto o Admin pode ligar um resumo diário por e-mail para uma ou mais pessoas de fora da plataforma (nome e e-mail, os "donos" do projeto, que não precisam ter conta). Dois lugares:

- **Em cada projeto** (Projetos › menu ⋮ › *Editar projeto*, só Admin): aba **Resumo para o dono** (`OwnerReportFields`, estado em `useOwnerReportForm`), com o liga/desliga, **Quem recebe**, **Ver prévia** (monta sem enviar) e **Enviar teste para mim**. Grava no *Salvar* da janela. Sem movimento no período, o dono não recebe e-mail.
- **Em Configurações › Disparos** (linha **Resumo para os donos**, `OwnerScheduleDialog`): o liga/desliga geral e, em *Configurar*, o **Horário** e os **Dias** de envio, valendo para todos os projetos (padrão **8h, segunda a sexta**, fuso de Brasília) e a lista *Projetos com o resumo ligado*. Cada projeto ainda precisa estar ligado na sua janela.

O período são os **dias inteiros** desde o último dia de envio (na segunda, sexta a domingo). O e-mail tem, em linguagem simples:

| Seção | O que mostra |
| :-- | :-- |
| Progresso da sprint | % das tarefas da sprint atual, com *Testando* valendo metade. |
| Concluídas | O que chegou em *Concluído* no período. |
| Entregues para teste | O que entrou em *Testando* no período (as que já estavam lá viram só uma linha de total). |
| Em andamento | O que está em *Fazendo*; marca "começou no período" quando for o caso. Tarefa que voltou do teste não aparece como reprovada. |
| Impedidas | O que está impedido, com o tipo do motivo. |
| Próximas | *A fazer* e backlog da sprint, até 8, depois "e mais N atividades". |

O e-mail **não traz horas, links para o app nem menção a reprovação** no teste (assunto interno). **Projeto sem movimento no período não recebe e-mail**: o envio fica registrado como *Pulado*. Cada projeto manda no máximo um e-mail por dia (trava por projeto e dia: um índice único no banco impede envio em dobro, mesmo se o cron rodar duas vezes).

O envio sai pelo **mesmo webhook do n8n do e-mail dos avisos** (`notification_settings`, com o tipo `sprintflow_project_owner_report` no corpo), então o **fluxo do n8n não muda**. A edge function `project-owner-reports` é chamada pelo pg_cron `project-owner-reports-hourly` (minuto 7 de cada hora; a função decide se é a hora), com o mesmo segredo dos relatórios (`team_reports_cron_secret`). Modos: `cron`, `preview` e `test`. Só o Admin lê ou escreve nas tabelas desse recurso (RLS).

#### 3. Chave da Automação IA

O Admin é quem repassa a API key do endpoint `dev-tasks-sync` ao time. Ela fica no segredo `DEV_TASKS_SYNC_SECRET` das edge functions do Supabase. Trocar o segredo invalida a chave de todo mundo.

## Parte 3 — Referência técnica

### 3.1 Stack

| Camada | Tecnologia | Versão |
| :-- | :-- | :-- |
| Interface | React | ^18.3.1 |
| Build | Vite (plugin React SWC) | ^5.4.19 |
| Linguagem | TypeScript | ^5.8.3 |
| Estilo | Tailwind CSS + shadcn/ui (Radix) | ^3.4.17 |
| Rotas | React Router DOM | ^6.30.1 |
| Dados assíncronos | TanStack React Query | ^5.83.0 |
| Formulários / validação | React Hook Form + Zod | ^7.61 / ^3.25 |
| Backend | Supabase (PostgreSQL, Auth, Storage, Edge Functions, pg_cron) | @supabase/supabase-js ^2.99.3 |
| Gráficos | Recharts | ^2.15.4 |
| Datas | date-fns (pt-BR) | ^3.6.0 |
| Avisos | Sonner | ^1.7.4 |
| Testes | Vitest + Testing Library; Playwright configurado | ^3.2.4 / ^1.57.0 |
| Edge functions | Deno | — |
| Automações | n8n | externo |
| Hospedagem | Servidor próprio da empresa (nginx, Ubuntu), com o site estático gerado pelo `npm run build` | — |

O `@hello-pangea/dnd` está nas dependências, mas o quadro usa o arrastar e soltar nativo do navegador.

### 3.2 Rodar localmente

Pré-requisitos: Node.js 20+ e npm.

```bash
npm install
```

Crie um `.env` na raiz (não existe `.env.example`):

| Variável | Para quê |
| :-- | :-- |
| `VITE_SUPABASE_URL` | URL da API do Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave pública (anon) |
| `VITE_SUPABASE_PROJECT_ID` | Id do projeto Supabase (`yebysppnnwvudnjyydra`) |

Todas as `VITE_*` vão para o bundle do navegador, ou seja, são **públicas**. Quem protege os dados é a RLS do banco.

```bash
npm run dev
```

O servidor sobe em `http://localhost:8080` (definido em `vite.config.ts`). A configuração de preview do Claude Code (`.claude/launch.json`) usa a porta 5180.

Outros scripts: `npm run build`, `npm run build:dev`, `npm run lint`, `npm run preview`.

### 3.3 Estrutura de pastas

```
sprintflow-hubvision/
├── index.html                     # Página base
├── schema.sql                     # Esquema de referência do banco (ver 3.5)
├── n8n/                           # (local) Fluxo dos relatórios e exemplos de payload
├── public/
│   └── sprites/                   # Folha de sprites opcional dos mascotes (fora do git)
├── src/
│   ├── components/
│   │   ├── dashboard/             # Minhas pendências, Corrida da Inovação
│   │   ├── metrics/               # Relatórios automáticos, histórico de envios e resumo do dono do projeto
│   │   ├── planning/              # Planning semanal: reunião, atividades, datas, planilha
│   │   ├── projects/              # Janela Editar projeto (dados, equipe, resumo para o dono)
│   │   ├── qa/                    # Card Teste e selo "Parcialmente concluída"
│   │   ├── reactions/             # Reações da Semana do time: seletor de emojis e animação
│   │   ├── portfolio/             # Gráfico de tempo por projeto e tabela comparativa
│   │   ├── roadmap/               # KPIs, timeline, velocidade, retrospectiva, backlog, marcos
│   │   ├── ui/                    # Componentes base (shadcn)
│   │   ├── AppLayout.tsx          # Topo, menu de ícones e chama do dia
│   │   ├── KanbanBoard.tsx        # Quadro com arrastar e soltar
│   │   ├── TaskCreateModal.tsx    # Nova tarefa
│   │   ├── TaskDetailModal.tsx    # Detalhes, anexos, histórico e comentários
│   │   ├── SprintTrophies.tsx     # Troféus da sprint
│   │   ├── LiveTrophyRace.tsx     # (local) Disputa da sprint em andamento
│   │   └── ProjectMascot.tsx      # Mascotes dos projetos (desligados)
│   ├── contexts/AuthContext.tsx   # Sessão do usuário
│   ├── hooks/                     # useIsAdmin, useProfiles, useProject…
│   ├── integrations/supabase/     # Cliente e tipos gerados
│   ├── lib/                       # Regras puras: troféus, métricas de roadmap e equipe, validação, erros
│   ├── pages/                     # Uma página por rota
│   ├── test/                      # Testes unitários
│   └── App.tsx                    # Rotas e guarda de login
└── supabase/
    ├── config.toml                # Projeto e verify_jwt das edge functions
    ├── functions/                 # Edge functions (ver 3.7)
    ├── migrations/                # 75 migrations SQL (rollbacks em supabase/rollbacks/)
    └── diagnostics/               # SQL de diagnóstico da criação de usuários
```

### 3.4 Arquitetura

```mermaid
flowchart TD
    Browser["SPA React<br/>(navegador)"]
    Host["Servidor próprio<br/>nginx · site estático"]
    Supa["Supabase<br/>PostgREST · Auth · Storage"]
    PG[("PostgreSQL<br/>RLS + triggers + pg_cron")]
    Fn["Edge Functions<br/>admin-users · dev-tasks-sync<br/>team-reports · project-owner-reports · e-mail"]
    IA["Assistente de IA<br/>(Claude Code, Cursor…)"]
    N8N["n8n"]
    WA["WhatsApp<br/>(privado dos gestores · grupo geral)"]
    LovMail["API de e-mail do Lovable"]

    Browser -->|carrega o site| Host
    Browser -->|REST / RPC com JWT| Supa
    Supa --> PG
    Browser -->|functions.invoke com JWT| Fn
    IA -->|POST com x-api-key| Fn
    PG -->|pg_cron de hora em hora| Fn
    Fn -->|service_role| PG
    Fn -->|webhook + x-sprintflow-secret| N8N
    N8N --> WA
    Fn -->|e-mails de autenticação| LovMail
```

- **Não há servidor de aplicação próprio.** O frontend fala direto com o Supabase. O que precisa de privilégio (gerenciar usuários, receber tarefas da IA, montar relatórios) roda em edge functions com a `service_role`, que checam quem chamou antes de agir.
- **A segurança está na RLS.** A guarda de rota do frontend só confere se há login. Quem pode ver e mudar cada linha é decidido pelas políticas do banco.
- **Regras de negócio no banco:** minutos obrigatórios ao concluir, sincronização minutos ↔ horas, dependências e histórico de status são triggers. Os indicadores da Visão geral são RPCs (`portfolio_projects`, `portfolio_kpis`) com `SECURITY INVOKER`, ou seja, respeitam a RLS de quem chama.
- **Métricas, troféus e roadmap são calculados no navegador**, a partir das tarefas e do histórico de atividades.
- **Carregamento sob demanda.** Só o login vai no pacote inicial. Cada página é um `lazy()` e as demais são baixadas em segundo plano depois de 1,5 s. Um erro numa página não derruba o menu.

### 3.5 Banco de dados

```mermaid
erDiagram
    profiles ||--o{ user_roles : tem
    profiles ||--o{ projects : "é dono"
    projects ||--o{ project_members : equipe
    profiles ||--o{ project_members : participa
    projects ||--o{ sprints : tem
    projects ||--o{ roadmap_items : tem
    sprints ||--o{ roadmap_items : agrupa
    roadmap_items ||--o| roadmap_items : "depende de"
    profiles ||--o{ roadmap_items : "responsável"
    roadmap_items ||--o{ roadmap_item_activity : histórico
    roadmap_items ||--o{ task_comments : comentários
    roadmap_items ||--o{ task_attachments : anexos
    sprints ||--o{ sprint_items : legado
    report_settings ||--o{ report_runs : envios
```

| Grupo | Tabelas |
| :-- | :-- |
| Acesso | `profiles` (com `is_qa`), `user_roles` |
| Avisos | `notifications` |
| Reações | `team_reactions` |
| Projetos | `projects`, `project_members` |
| Trabalho | `sprints`, `roadmap_items`, `roadmap_item_activity`, `task_comments`, `task_attachments`, `task_impediments`, `task_events`, `sprint_projects`, `sprint_items` |
| Relatórios | `report_settings`, `report_runs` |
| Resumo do dono do projeto | `project_owner_reports`, `project_owner_report_settings`, `project_owner_report_runs` |
| E-mail | `email_send_log`, `email_send_state`, `email_unsubscribe_tokens`, `suppressed_emails` |

`roadmap_items` é a tabela das tarefas. A sprint de cada tarefa vem de `roadmap_items.sprint_id`; a tabela `sprint_items` é da primeira versão e o app não a usa mais.

Colunas que valem conhecer:

- `projects.project_type` — `standard` (sprints + kanban) ou `log` (diário de atividades).
- `projects.status` — `active`, `completed` ou `suspended`.
- `projects.mascot` — mascote escolhido para o projeto (os mascotes estão desligados no código).
- `projects.hide_from_weekly` — esconde o projeto do relatório semanal. Substitui `projects.in_weekly_report`, que não é mais usado.
- `report_settings.weekly_content` (jsonb) — frases e texto complementar da semana (`week`, `phrases`, `highlights`).
- `roadmap_items.qa_brief` (jsonb) — respostas do dev para o QA (`what`, `where`, `steps`, `attention` ou `fixed`).
- `roadmap_items.status`, `priority`, `difficulty_level`, `task_type`, `actual_minutes`, `estimated_minutes`, `due_date`, `assignee_id`, `depends_on_task_id`.
- `roadmap_items.actual_hours` e `estimated_hours` — as mesmas medidas em horas, preenchidas pelo gatilho `roadmap_item_sync_minutes_trg` (minutos ↔ horas, nos dois sentidos; se a gravação mudar os dois, valem os minutos). **Não remover:** a edge function `team-reports` lê `actual_hours`.
- `sprints.status` e `sprints.finished_at` — o padrão no banco é `planning`, mas a tela cria a sprint já como `active`.
- `profiles.is_active` — conta ativa ou desativada pelo Admin.
- `profiles.is_qa` — a pessoa é QA (só o Admin muda, pela função `set_user_qa`; vale só para conta ativa, `is_qa(uid)`).
- `profiles.reactions_enabled` — a pessoa recebe reações na Semana do time (cada um muda o próprio, em Meu perfil).
- `roadmap_items.qa_state` (`waiting` | `testing` | nulo), `qa_entered_at`, `qa_started_at`, `qa_tester_id`, `qa_reject_count`, `qa_last_reject_reason`, `qa_last_rejected_at`, `qa_last_rejected_by`, `qa_approved_at`, `qa_approved_by` — a fila e o histórico do teste. Só as funções do QA mudam essas colunas: o gatilho `roadmap_item_qa_guard` desfaz qualquer mudança feita por fora.
- `weekly_plannings.week_start` / `week_end` — início e fim reais do planning (qualquer dia de início, fim a partir do início, até 42 dias; dois plannings não cobrem o mesmo dia). `days_off_dates` (date[]) guarda os feriados como datas; a coluna antiga `days_off` (dias da semana) ficou sem uso, só para o rollback.

Enum: `app_role` (`admin`, `user`). Os demais valores são texto validado por trigger ou pela tela.

Triggers:

| Trigger | O que faz |
| :-- | :-- |
| `on_auth_user_created` | Cria o `profiles` de cada conta nova. |
| `projects_add_owner_member` | Coloca o dono na equipe do projeto. |
| `roadmap_item_sync_minutes_trg` | Mantém `actual_minutes`/`actual_hours` e `estimated_minutes`/`estimated_hours` iguais. Roda antes dos outros (ordem alfabética). |
| `validate_roadmap_item_trigger` | Valida dificuldade e tipo, e exige minutos gastos ao concluir. |
| `roadmap_item_demand_done_trg` | Quando uma demanda é concluída, resolve o impedimento ligado e devolve a tarefa para onde estava. |
| `roadmap_item_impediment_guard_trg` | Só deixa a tarefa ir para `blocked` com um impedimento aberto, e fecha o impedimento quando ela sai de `blocked` por outro caminho. |
| `validate_roadmap_item_dependency_trg` | Barra dependência inválida ou em círculo e o início de tarefa com dependência aberta. |
| `roadmap_item_activity_trigger` | Grava criação e troca de status no histórico. |
| `update_*_updated_at` | Atualiza `updated_at`. |

Funções:

| Função | Para quê |
| :-- | :-- |
| `has_role`, `is_project_member`, `users_share_project`, `can_access_roadmap_item` | Auxiliares das políticas de RLS. |
| `block_roadmap_item`, `resolve_roadmap_item_impediment`, `create_impediment_demand` | Sinalizar (com demanda opcional), resolver e criar a demanda de um impedimento. São o único jeito de escrever em `task_impediments` (que o app só lê); conferem se quem chama tem acesso à tarefa. |
| `search_profiles` | Busca colegas por e-mail ao montar a equipe (mínimo 2 letras, até 20 resultados). |
| `portfolio_projects`, `portfolio_kpis` | Indicadores da Visão geral. |
| `bootstrap_admin_by_email` | Dá o perfil Admin a uma conta. Só a `service_role` executa. |
| `verify_team_reports_cron_secret` | Confere o segredo do pg_cron nas edge functions de relatórios (`team-reports` e `project-owner-reports`). |
| `set_planning_dates(id, início, fim)` | Admin muda as datas de qualquer planning; ajusta a sprint da semana e recalcula as pendências. `planning_week_label(início, fim)` monta o rótulo "08/12 a 19/12". |
| `is_qa`, `set_user_qa`, `list_qa_tasks`, `qa_start_test`, `qa_stop_test`, `qa_approve`, `qa_reject`, `qa_reopen` | Teste (QA). As ações (`qa_start_test`, `qa_stop_test`, `qa_approve`, `qa_reject`, `qa_reopen`) exigem Admin ou QA; `set_user_qa` é só Admin; `list_qa_tasks` devolve `can_act` para a tela. `notify_qa_transition` (gatilho) cria os avisos `qa_testing` e `qa_approved`; `qa_reject` e `qa_reopen` criam o `qa_rejected`. |
| `send_reaction`, `my_unseen_reactions`, `mark_reactions_seen`, `team_reactions_summary` | Reações da Semana do time. São o único acesso a `team_reactions`; `team_reactions_summary` só devolve os elogios, nunca cobrança ou zoeira. |
| `enqueue_email`, `read_email_batch`, `delete_email`, `move_to_dlq` | Fila de e-mails. Só a `service_role` executa. |

Storage: bucket privado `task-attachments`, até 10 MB por arquivo. O caminho começa pelo id da tarefa, e as políticas usam isso para checar o acesso.

**`schema.sql` e as migrations.** O `schema.sql` é um esquema de referência, com "políticas de exemplo". As políticas reais são as das migrations. A migration `team_reports` registra que o banco atual foi montado a partir do `schema.sql`: por isso algumas tabelas ficaram com RLS ligada e sem nenhuma política, e as migrations de `20260929…` e `20261021…` existem para repor essas políticas. Política nova deve ir numa migration, e de forma que possa rodar duas vezes (`DROP POLICY IF EXISTS` antes do `CREATE POLICY`).

### 3.6 Segurança e permissões

Resumo das políticas em vigor (migrations):

| Tabela | Ler | Criar | Alterar | Excluir |
| :-- | :-- | :-- | :-- | :-- |
| `projects` | dono ou membro | qualquer um, como dono | dono ou membro | só o dono |
| `project_members` | membros | só o dono | — | só o dono |
| `sprints` | membros | membros | membros | membros |
| `roadmap_items` | membros | membros | membros | membros |
| `task_comments` | membros | membros, como autor | só o autor | autor |
| `task_attachments` | membros | membros, como quem enviou | — | quem enviou |
| `roadmap_item_activity` | membros | membros (o trigger grava sozinho) | — | — |
| `profiles` | você e quem divide projeto com você | — | o próprio | — |
| `user_roles` | o próprio | — | — | — |
| `report_settings`, `report_runs` | Admin | — | Admin (settings) | — |
| `project_owner_reports`, `project_owner_report_settings`, `project_owner_report_runs` | Admin | Admin (donos) | Admin (donos e horário) | Admin (donos) |
| `team_reactions` | só pelas funções | só pela função `send_reaction` | só pela função `mark_reactions_seen` | — |
| `task_impediments` | membros | só pela função `block_roadmap_item` | só pela função `resolve_roadmap_item_impediment` | — |

O Admin tem acesso total a `projects`, `project_members`, `sprints`, `roadmap_items`, `sprint_items`, `task_comments` e `task_attachments`, e lê todos os `profiles`. Sprint ou tarefa sem projeto só é vista por quem a criou.

- **Três camadas**, da mais fraca para a mais forte:
  1. o menu esconde *Usuários* de quem não é Admin;
  2. a rota (`ProtectedRoute`) só confere se há login;
  3. a RLS, o trigger ou a edge function recusa.

  Só a terceira é segurança de fato.
- **Edge functions com a `service_role`** conferem quem chama:
  - `admin-users` exige o JWT de um Admin;
  - `team-reports` e `project-owner-reports` exigem o JWT de um Admin ou o segredo do pg_cron;
  - `dev-tasks-sync` exige a `x-api-key` do time.
- **Conta desativada** fica com `profiles.is_active = false` e é banida no Auth do Supabase, então não consegue mais logar.
- **Funções internas** (fila de e-mail, `handle_new_user`, `add_owner_as_member`, `bootstrap_admin_by_email`) tiveram o `EXECUTE` revogado de `anon` e `authenticated`.

### 3.7 Integrações

**Edge functions** (`supabase/functions/`):

| Função | Gatilho | O que faz | `verify_jwt` |
| :-- | :-- | :-- | :-: |
| `admin-users` | Tela Usuários | Lista contas, **cria conta já confirmada (`create_user`)**, troca perfil, ativa/desativa e exclui. Exige Admin. | sim |
| `dev-tasks-sync` | Assistente de IA, `POST` com `x-api-key` | Cria ou atualiza tarefas em lote num projeto. | não |
| `team-reports` | pg_cron de hora em hora (minuto 2, espera de até 120 s), e a tela Disparos | Monta o resumo diário, o semanal (PDF) ou a mensagem personalizada, entrega ao webhook do n8n e registra o envio. Modos `cron`, `preview` (a **Prévia**: monta sem enviar), `send` (enviar agora), `weekly_content` (projetos e textos da semana) e `weekly_phrases` (frases sugeridas pela IA). | não |
| `project-owner-reports` | pg_cron de hora em hora (minuto 7), e o cartão do projeto / tela Disparos (Admin) | Monta o e-mail diário de cada dono de projeto (só projetos ligados e com movimento) e entrega ao webhook do n8n dos avisos (`kind: sprintflow_project_owner_report`), registrando em `project_owner_report_runs`. Modos `cron`, `preview` e `test`. | não |
| `auth-email-hook` | Supabase Auth | Monta os e-mails de cadastro, convite, link mágico, recuperação e troca de e-mail e os põe na fila. | não |
| `planning-transcribe` | pg_cron a cada minuto (só com a IA ligada e pedaço na fila) e a tela Planning (Admin) | Pega os pedaços de áudio da fila (`claim_audio_chunks`), manda para a IA configurada (OpenAI / Gemini / compatível), guarda o texto com o horário da reunião, apaga o arquivo e, com todos prontos, grava **uma parte nova da transcrição do projeto** (`finish_recording_if_ready`). No Gemini Transcribe manda `audioTranscriptionConfig` (pt-BR + vocabulário com projetos e pessoas ativos) e, se a API recusar (400), tenta de novo só com o áudio. Modos `cron`, `run` (Transcrever agora) e `test` (Testar conexão, devolve a lista de modelos). | não |
| `planning-ai` | pg_cron a cada minuto (só com a IA ligada e pedido na fila) e a tela Planning (Admin) | Lê a transcrição em blocos (`claim_ai_block`), pede à IA as atividades em JSON (OpenAI com esquema, Gemini em JSON, Claude pelo SDK oficial com saída estruturada e *fallback* de recusa no servidor), junta e tira repetidas, casa projeto e pessoa (`logic.ts`) e grava as sugestões *a revisar*. Trabalha **por projeto** (`planning_id` + `project_id`): o cron começa sozinho os projetos devolvidos por `planning_ai_due()` (até 5 por vez) e cada pedido troca só as sugestões pendentes do mesmo projeto. Recusa modelo de transcrição na parte das atividades. Modos `start` (com `project_id`), `run`, `cron`, `test` e `split` (pedido do gestor: gestor ou Admin, um texto de até 12 mil letras por chamada, responde na hora e não grava nada; regras em `request.ts`). Só começa uma chamada à IA nos primeiros 30 s de cada execução (limite de ~150 s da função). | não |
| `notifications-email` | pg_cron a cada minuto (só com o e-mail ligado e aviso pendente) e a tela Disparos | Monta o e-mail de cada aviso e entrega ao webhook do n8n, que envia por SMTP; modos `test` e `status` para o Admin. | não |
| `process-email-queue` | pg_cron a cada 5 segundos | Envia a fila de e-mails pela API de e-mail do Lovable, respeitando limites e tentativas. | sim |

Nas funções com `verify_jwt = false`, a autenticação é feita dentro da própria função.

**`dev-tasks-sync` em detalhe.** O corpo é:

```json
{
  "project": "Nome do projeto",
  "sprint": "Nome da sprint (opcional)",
  "author_email": "dev@hubvision.com.br",
  "tasks": [
    { "title": "…", "description": "…", "status": "done", "priority": "high",
      "task_type": "BE", "difficulty_level": "medium", "estimated_minutes": 180,
      "actual_minutes": 150, "assignee_email": "colega@hubvision.com.br" }
  ]
}
```

- Projeto e sprint são achados pelo nome exato, sem diferenciar maiúsculas. Nome que não existe ou que bate com mais de um dá erro.
- `author_email` precisa ser de alguém que já logou no SprintFlow. Ele vira o criador das tarefas.
- **Sem duplicar:** se já existe tarefa com o mesmo título no projeto, ela é atualizada, e só os campos enviados mudam.
- Passar para `done` exige `actual_minutes` maior que zero.
- **Tempo em minutos.** `actual_minutes` e `estimated_minutes` são minutos inteiros. Os campos antigos `actual_hours` e `estimated_hours` continuam aceitos, do mesmo jeito de antes; o banco converte. Se vierem os dois, valem os minutos.
- A resposta traz o total de `created`, `updated` e `failed` e o resultado de cada tarefa.

**Relatórios no n8n**. O fluxo exportado está em `n8n/sprintflow-relatorios.workflow.json`, com exemplos de payload em `n8n/exemplos/`. Ele tem:

1. um **Webhook** em `sprintflow-relatorios`, que confere o `x-sprintflow-secret`;
2. um nó **Code** que gera um item por destino de `whatsapp_targets` (os números dos gestores no diário, o grupo no semanal). Quando o payload traz `document` (o semanal), o item vai para `sendMedia` com o PDF; senão, para `sendText` com o `text`;
3. **Enviar WhatsApp** (HTTP Request, no formato da Evolution API, em `/message/{{ $json.endpoint }}/HubVision`), que roda uma vez por destino.

O PDF do semanal é gerado na própria edge function (`supabase/functions/team-reports/weekly-pdf.ts`, com `pdf-lib`). As fontes (Barlow e Barlow Condensed, licença SIL OFL) e a marca HV ficam embutidas em `pdf-assets.ts`, então gerar o PDF não depende de rede. No payload ele vai em `document: { file_name, mimetype, base64, caption }`.

O webhook deve responder só depois do último nó (*When Last Node Finishes*). Assim, se o envio falhar, o SprintFlow registra *Falhou*. Um envio automático do mesmo período nunca sai duas vezes: a função confere o histórico, e há um índice único no banco como rede de segurança.

**E-mails de autenticação.** Saem de `noreply@notificacao.hubvision.com.br`, pela API de e-mail do Lovable (segredo `LOVABLE_API_KEY`). Vão por uma fila (pgmq), com registro em `email_send_log` e lista de supressão em `suppressed_emails`.

Segredos das edge functions: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DEV_TASKS_SYNC_SECRET` e `LOVABLE_API_KEY`. O segredo do cron dos relatórios fica no Vault do banco (`team_reports_cron_secret`) e é criado pela própria migration; o resumo do dono do projeto usa o mesmo segredo.

### 3.8 Deploy

O site **não é mais publicado pelo Lovable**. O endereço do sistema é **https://sprintflow.hubvision.com.br**, num servidor próprio da empresa (nginx, Ubuntu). O endereço antigo, `sprintflow-hubvision.lovable.app`, não funciona mais. Não há workflow de deploy no repositório.

1. O código fica no GitHub. Toda alteração é feita na branch `dev` e entra na `main` por pull request.
2. **Fazer o merge na `main` NÃO publica o site.** A publicação é manual: rode `npm run build` e copie o conteúdo da pasta `dist/` para a pasta do site no servidor.
3. O banco é um projeto Supabase na nuvem (`yebysppnnwvudnjyydra`). A CLI está ligada a ele (`supabase/.temp`).

Pontos a saber:

- **Migrations não fazem parte do deploy do site.** São aplicadas **à mão, no SQL Editor do Supabase**, antes ou junto do código que depende delas (cada migration diz isso no cabeçalho). O desfazer de cada uma está em `supabase/rollbacks/`. A tela Métricas, por exemplo, avisa quando a migration `team_reports` ainda não foi aplicada.
- **Edge functions também não.** Cada função é publicada pela CLI do Supabase: `npx supabase login` uma vez e, para cada função alterada, `npx supabase functions deploy <nome> --project-ref yebysppnnwvudnjyydra`. O `supabase/config.toml` mantém `verify_jwt = false` em `team-reports`, `notifications-email`, `project-owner-reports`, `dev-tasks-sync`, `planning-transcribe`, `planning-ai` e `auth-email-hook` (a autenticação é feita dentro da função). Os segredos são configurados no Supabase.
- **A URL da edge function está fixa no código** em dois lugares: na tela Automação IA e nos agendamentos do pg_cron das migrations (`team_reports`, `disparos_ajustes`, `resumo_dono_projeto` e as do planning). Se o projeto Supabase mudar, todos precisam mudar.

### 3.9 Testes

```bash
npm run test
```

```bash
npm run test:watch
```

Os testes ficam em `src/test/`. `sprint-trophies.test.ts` cobre o cálculo dos troféus e da temporada. `team-reports-format.test.ts` cobre o texto do resumo diário, o período e a leitura dos números de WhatsApp (as partes puras da edge function ficam em `supabase/functions/team-reports/format.ts`). `weekly-progress.test.ts` cobre o % de cada projeto, o texto, a legenda e o nome do arquivo do semanal. `weekly-pdf.test.ts` gera o PDF de verdade (uma página, várias páginas, sem projetos); com `SAMPLE_PDF=arquivo.pdf` ele também salva o PDF para conferir o visual. `report-settings-card.test.tsx` e `report-preview-dialog.test.tsx` cobrem os cartões e a pré-visualização na tela Métricas. `profiles.test.ts` cobre apelido e iniciais. `example.test.ts` é o teste de exemplo do modelo. Entre os mais recentes: `qa.test.ts` (regras de arrastar do quadro Teste, progresso com *Testando* valendo metade, filtros), `spreadsheet.test.ts` (leitura de .xlsx/.csv e colunas), `person-filter.test.ts`, `new-user.test.ts`, `work-capacity.test.ts` e `planning.test.ts` (datas livres, feriados por data, sobreposição), `project-owner-reports.test.ts` e `project-owner-reports-ui.test.ts` (classificação e e-mail do dono do projeto) e, ampliados, `team-reports-format.test.ts` e `weekly-progress.test.ts` (período em dias inteiros, Aguardando QA, entregas na semana).

O `vitest.config.ts` aponta os imports `npm:pdf-lib@…` da edge function (Deno) para o `node_modules`, e `src/test/npm-specifiers.d.ts` dá os tipos.

Estado em 15/12/2026 (`npx vitest run`): **328 testes em 44 arquivos passam e nenhum falha.** Em 16/12/2026, com `manager.test.ts` (tela do Gestor e ajuste de datas): **353 em 48**; com `plan-origin.test.ts`: **357 em 49**; com `urgency.test.ts`: **360 em 50**; com `manager-request.test.ts`: **374 em 51**.

O Playwright está configurado (`playwright.config.ts`, no padrão do Lovable), mas não há testes de ponta a ponta escritos. Não há testes SQL para as políticas de RLS.

---

### Anexo — em andamento

- **Teste próprio** (migration `20270117000000_teste_proprio.sql`, rollback em `supabase/rollbacks/`; nenhuma função para republicar). **Aplicada em produção em 18/12/2026**; falta o site. Pode rodar antes do site e mais de uma vez: sem o site novo, tudo continua indo para o QA. O site novo precisa dela (grava e lê `test_mode`).
  - **Como funciona.** Ao mandar para Testando, a pessoa escolhe quem testa (`roadmap_items.test_mode`): `self` (ela mesma; sem as 4 perguntas, só o tempo; não entra na fila nem nos avisos do QA; quem pode concluir a atividade conclui) ou `qa` (como antes, com as 4 perguntas). Em Testando só dá para passar de `self` para `qa` ("Passar para o QA", que pede as perguntas e põe na fila naquela hora). Reprovada pelo QA volta direto para o QA (só na tela). IA e n8n sempre `qa`. Fora de Testando e Concluído volta sozinho para `qa`; em Concluído fica guardado como foi testada. Teste próprio não conta como aprovação do QA.
  - **Banco.** Troca trechos (`pg_temp.sf_swap`) de `roadmap_item_qa_guard`, `roadmap_item_qa_brief_guard`, `notify_qa_transition`, `list_qa_tasks` (só `qa`) e `list_bugs` (traz `test_mode`); os gatilhos das perguntas e dos avisos passam a olhar também `test_mode`.
  - **Código.** `SendToTestDialog` (pergunta e modo `handoff`), `SelfTestBadge`, `isSelfTest`/`waitsForQa`/`sentToTestMessage` em `src/lib/qa.ts`; usados no quadro da sprint, na atividade, em Bugs e em Tarefas avulsas. Testes em `src/test/send-to-test-dialog.test.tsx` e `src/test/qa.test.ts`.
- **Moedas e skins da corrida** (migration `20270116000000_moedas_e_skins.sql`, rollback em `supabase/rollbacks/`; nenhuma função para republicar). **Aplicada em produção em 18/12/2026**; falta o site. Só cria tabelas e funções novas e pode rodar antes do site. O rollback apaga saldos e compras: guardar uma cópia antes.
- **Tutorial guiado, Novidades e tempo do relógio ao lado do informado** (migrations `20270114000000_tempo_do_relogio.sql` e `20270115000000_novidades_vistas.sql`, rollbacks em `supabase/rollbacks/`; nenhuma função para republicar; as duas podem rodar antes do site e mais de uma vez). **Aplicadas em produção em 18/12/2026**; falta o site.
  - **Tempo do relógio.** `task_clock_minutes(id)` soma todos os períodos do relógio da atividade (inclusive os trocados por outro valor) mais o que está contando; roda com a permissão de quem chama. `manager_sprint` ganha `clock_minutes` em cada atividade, trocando só um trecho (`pg_temp.sf_swap`). Tela: `TimeSpentLines` em `src/components/TaskClockHint.tsx` e `src/hooks/useClockMinutes.ts`.
  - **Novidades vistas.** Tabela `news_seen` (pessoa, id da novidade, quando), cada um só lê e grava as suas; `my_seen_news()` e `mark_news_seen(ids)`. Sem a migration, o site guarda as vistas só no navegador (`localStorage`, chave `sf-news-seen:<id da pessoa>`), e as duas listas se somam depois.
  - **Código.** `src/components/help/` (`HelpMenu`, `GuidedTour`, `WhatsNewDialog`), `src/lib/tour.ts` (passos por perfil e posição do cartão) e `src/lib/whats-new.ts` (lista e filtro por perfil). O que o tutorial acende tem `data-tour` (menu, itens do menu, sininho, perfil, Ajuda, Semana do time e blocos da tela do Gestor). Testes em `src/test/help-tour-news.test.ts`.

- **Pedidos do gestor com IA** (migration `20270108000000_pedido_do_gestor.sql`, rollback em `supabase/rollbacks/`; **republicar `planning-ai`**; dependência nova `pdfjs-dist`, carregada só quando alguém escolhe um PDF). **Migration aplicada em produção em 16/12/2026** e conferida (a Sprint 1 seguiu em 23 de 63). Faltam, nesta ordem: 1) a função `planning-ai`; 2) o site. Até a função ser publicada, a separação por IA do *Novo pedido* não funciona; o resto segue normal. Testada em banco local com todas as migrations (39 casos, com rollback).
  - **Banco.** `manager_ask` (`now`, `next` ou NULL) em `roadmap_items`, `inbox_items` e `planning_drafts`; pelo site ninguém põe nem tira (`guard_manager_ask`). `manager_request_context()` devolve sprint, projetos e equipes, pessoas com a carga, concluídas recentes e o que espera o planning. `manager_create_tasks(itens, quando)` é a única porta de criação do gestor: tudo ou nada, até 100 por vez, e o id vem da tela, então repetir o envio não duplica. As travas de só leitura não mudam. O projeto entra na sprint e a pessoa entra na equipe, se faltarem. A migration troca trechos de 9 funções que já existem e para sem alterar nada se alguma estiver diferente.
  - **Tela.** `ManagerRequestDialog`, `RequestRowCard`, `src/lib/manager-request.ts` (sugestões e rascunho), `src/lib/pdf-text.ts` e `planning/ManagerRequestsStrip`. O selo está dentro do `PlanBadge`.
  - **Limite.** Urgente para o próximo planning fica com importância *Crítica*, sem ir ao topo; o Admin marca *Urgente* depois, se quiser.

- **Selos planejada e não planejada** (migration `20270107000000_origem_e_topo.sql`, rollback em `supabase/rollbacks/`; nenhuma função para republicar). **Aplicada em produção em 16/12/2026**, com um acerto no mesmo dia: a foto da Sprint 1 (`start_snapshot`) é de 14/12 e tinha 7 atividades criadas depois do planning, que voltaram a *não planejadas*; a regra no arquivo já está corrigida. Falta o site. Testada em banco local com todas as migrations do projeto (55 casos).
  - **Banco decide.** `roadmap_items.plan_origin` (`planned`, `unplanned` ou NULL = já existia), `planning_id`, `plan_set_by` e `plan_set_at`, escritos pelo gatilho `zz_track_plan_origin_trg`; gravar direto não tem efeito. O Admin corrige por `set_task_plan_origin`. Em `inbox_items`, só as funções do planning marcam `source = 'planning'` (`guard_inbox_origin`).
  - **`move_inbox_item_to_project`** leva a origem, o planning e a data em que o item nasceu.
  - **Gestor.** `manager_inbox` passa a contar o Backlog sem projeto: a porcentagem da Sprint 1 cai (em 16/12/2026, de 23 de 38 para 23 de 63). `manager_scope` devolve `sprint`, `unplanned` ou `before`. Na tela: *Só as de antes do planning* dentro de *Filtros*, contagem em cada aba e, ao clicar em um dia, quantas não planejadas nasceram nele.
  - **Urgente no topo.** `roadmap_items.is_top`, ligado só pelo Admin no detalhe da tarefa (`set_task_top`), com o aviso `task_top` para o responsável. No quadro da sprint: urgentes em cima e, depois, a ordem escolhida (padrão: mais recentes). Em Minhas tarefas: seção **Urgentes** acima de todas (a que está em teste fica em *Em andamento*, com o selo). No Teste: urgentes no começo da *Ordem da fila*; as outras ordens não mudam. Acima de 3 urgentes abertas no mesmo projeto, a tela avisa. Concluída deixa de contar. Código: `src/lib/urgency.ts` e `src/components/TopBadge.tsx`.
  - Código: `src/lib/plan-origin.ts` e `src/components/PlanBadge.tsx`.
- **Tela do Gestor, etapa 1, e datas do planning mais fáceis** (migration `20270106000000_gestor.sql`, rollback em `supabase/rollbacks/`; nenhuma função para republicar). Migration e `gestor_1_suporte.sql` **aplicados em 16/12/2026**; faltam o site e o `gestor_2_gestor.sql`. Ordem obrigatória: 1) a migration; 2) `supabase/scripts/gestor_1_suporte.sql`; 3) o site; 4) só então `supabase/scripts/gestor_2_gestor.sql`, que tira o Admin da conta do gestor. Sem a migration o site segue normal: a tela não aparece para ninguém e *Editar datas* só não ajusta o planning vizinho.
  - **Acesso.** `manager_access` guarda quem entra: `manager` (o gestor: a conta abre direto em `/gestor`, só tem esse item no menu e políticas restritivas a impedem de criar, editar ou apagar projetos, equipe, sprints, atividades, comentários e anexos) ou `support` (vê a tela e continua com o resto). Os outros Admins não veem. Só se libera por SQL.
  - **Sprints numeradas.** `weekly_plannings.sprint_number`, dado ao finalizar o planning. A em andamento na aplicação vira a Sprint 1; as anteriores ficam sem número.
  - **O que entra na sprint** (`manager_scope`): planejadas; *não planejadas* que entraram na sprint depois do planning; e *não planejadas* feitas no período em qualquer projeto, fora da sprint (concluídas no período ou que mudaram de situação nele e seguem em Fazendo, Testando ou Impedida). O que uma sprint fechada não concluiu continua contando nela, como *A fazer* ("Passou para frente").
  - **Tela** (`src/pages/ManagerPage.tsx`, `src/components/manager/`, contas em `src/lib/manager.ts`). O centro são as **duas barras de avanço, sempre alinhadas e juntas** (pedido principal do gestor; não separar nem esconder): **Dias da sprint** (um trecho por dia útil, com a data e *hoje*; o total de dias úteis em destaque, em que dia está e quantos faltam) e **Atividades planejadas** (o total em destaque, concluídas e quantas faltam). De cima para baixo: 1) as sprints do planning (`SprintSwitcher`); 2) `SprintOverview`: anel com a porcentagem das planejadas, frase do ritmo (compara o que foi feito com os dias que passaram), as duas barras e a faixa das não planejadas, que não enchem a barra. Clicar em um dia mostra quantas foram concluídas e quantas não planejadas nasceram nele, e abre cada uma na lista; 3) o filtro (abas *Todas*, *Planejadas* e *Não planejadas*, busca e *Filtros*, com projeto, pessoa e *Só as de antes do planning*), que vem antes dos números porque muda todos eles; 4) o card **Total**, em destaque, e seis cards por situação (`StatusCards`: a fazer, fazendo, testando, impedidas, reprovadas e concluídas), que somam o total e filtram a lista (*Reprovadas* = em Fazendo depois de reprovada no teste, fora de Fazendo); 5) horas em uma linha que abre disponíveis, estimadas e informadas; 6) as atividades, em *Lista* ou **Por projeto**; detalhe só de leitura. As animações (`reveal`, `ring-fill`, `today-pulse` no `tailwind.config.ts`) rodam ao abrir e ao trocar de sprint; quem pede menos movimento no sistema vê tudo parado.
  - **Editar datas**: calendário único de início e fim, atalhos de 1, 2 e 3 semanas, *Igual à sprint* quando as datas diferem e, se cruzar com outro planning, mostra como o outro fica e ajusta os dois ao salvar (`set_planning_dates(..., _adjust_neighbors)`). A sprint de um planning já fechado não muda.
  - Próximas etapas: 2) relógio automático de tempo; 3) horas por pessoa, dia e sprint.
- **Participantes do planning** (migration `20270113000000_participantes_do_planning.sql`, rollback em `supabase/rollbacks/`; pode rodar antes do site; **republicar `planning-ai`**). Coluna `weekly_plannings.participants` (`NULL` = não escolhido, vale o time todo); `planning_capacity` segue só com folga e ajuste de horas, porque é travada ao finalizar. `planning_open_work(planning)` conta as atividades em aberto por pessoa (rascunhos, ou tarefas e itens do Backlog sem projeto quando o planning está em andamento); `set_planning_participants(planning, pessoas, troca)` grava a lista e passa as atividades de quem saiu, tudo ou nada, só Admin, em preparação ou em andamento. `manager_sprint` devolve em `people` só os participantes, quando houver, e `has_participants`. Na tela, responsável fora da lista vira a pendência *Responsável fora do planning*, que precisa ser resolvida antes de finalizar. Sem a migration, o passo e os botões não aparecem. Código: `ParticipantsPicker`, `ParticipantsDialog`, `StartPlanningCard`, `planningPeople`, `suggestedParticipants` e `participantsMinutes` em `src/lib/planning.ts`. Testes: `planning-participants.test.ts`.
- **Relógio ao vivo** (migration `20270112000000_relogio_ao_vivo.sql`, rollback em `supabase/rollbacks/`; só leitura, pode rodar antes do site). O relógio conta em **toda** atividade que entra em *Fazendo*, de qualquer projeto, planejada ou não. `live_clocks` devolve o tempo de cada uma: a própria pessoa vê as suas; o gestor e os Admins, as de todos. O tempo aparece nos cartões do quadro da sprint, do Diário/Tarefas avulsas e de Bugs, e em Minhas tarefas (que passa a mostrar também as em *Fazendo* sem responsável criadas pela pessoa). Na tela do Gestor, o cartão **Fazendo agora** mostra, por pessoa, o que está sendo feito, desde que horas e há quanto tempo, com as de relógio parado recolhidas; atualiza a cada 30 segundos. Sem a migration, o cartão não aparece e os quadros seguem só com *Relógio parado*. Código: `src/lib/live-clock.ts`, `src/hooks/useLiveClocks.ts`, `src/components/manager/LiveCard.tsx`.


- **Corrida mais justa, títulos novos, Tarefas avulsas e resumo diário sem emojis** (migration `20270105000000_tarefas_avulsas_e_corrida.sql`, rollback em `supabase/rollbacks/`; **republicar `team-reports`**). Migration **aplicada em 15/12/2026**, antes do site; não depende da `20270104000000`. Sem ela, o card Tarefas avulsas não aparece, os testes valem como fáceis e sem o bônus de rapidez, e Guardião, Caça-Bugs e parte do Multiclasse ficam incompletos. Ela cria o projeto com `is_shared`, põe todos na equipe, acrescenta duas políticas restritivas em `roadmap_items` (só pesam nesse projeto) e recria `move_inbox_item_to_project` e `hall_of_fame_data`.

- **Telas mais simples: Disparos, Editar projeto e caixas de seleção** (só tela: sem migration e sem função para republicar). Disparos virou uma lista com janelas de configuração e um histórico só; Editar projeto ganhou abas e um *Salvar* único. Listas, menus e calendários **abrem sempre para baixo**: o hook `src/hooks/useOpenBelow.ts`, usado por `popover.tsx`, `select.tsx` e `dropdown-menu.tsx`, mede o conteúdo, sobe a página ou a janela quando falta espaço e limita a altura com `--room-below` (rolagem dentro da lista). Não use `side` nem `max-h` por conta própria nesses componentes.

- **Disparos revistos, perguntas do Teste e Corrida da Inovação** (migrations `20270103000000_semanal_e_teste.sql` e `20270104000000_teste_respostas_obrigatorias.sql`, rollbacks em `supabase/rollbacks/`; **republicar `team-reports` e `dev-tasks-sync`**). A `20270103000000` foi aplicada e as duas funções publicadas em 15/12/2026; o site foi publicado em seguida e a `20270104000000` foi aplicada em 16/12/2026. Ordem obrigatória: 1) migration `20270103000000` (só acrescenta colunas e o campo em `list_qa_tasks`); 2) as duas funções; 3) o site; 4) só então a `20270104000000`, a trava que recusa *Testando* sem as 4 respostas, inclusive pelo `dev-tasks-sync` (campo `qa_brief`). Se a trava entrar antes do site, ninguém consegue enviar para teste. Janelas de tempo e cálculo em `supabase/functions/team-reports/format.ts`; frases em `ai.ts` e `phrases.ts`; tela em `WeeklyTextsEditor.tsx`; perguntas em `src/lib/qa-brief.ts` e `SendToTestDialog.tsx`. A pista da corrida usa pontos de 1 pixel (`TRACK_PIXEL`) e ficou com metade da altura.

- **Corrida da temporada, etapa 1** (migration `20270102000000_corrida_temporada.sql`, rollback em `supabase/rollbacks/`; nenhuma função para republicar). Migration já aplicada em 15/12/2026: ela só recria `hall_of_fame_data`, que passa a usar a data de conclusão e a trazer prazo, resultado do teste e quem testou. Regras em `src/lib/season-race.ts` (testes em `season-race.test.ts`), telas em `src/components/race/`. Próximas etapas: ultrapassagem e missão do time; títulos de qualidade; nível, medalhas e pódio gravados.

- **Ordenação do Teste, nova Semana do time e reações** (migrations `20261231000000_qa_ordenacao.sql` e `20270101000000_reacoes.sql`, rollbacks em `supabase/rollbacks/`; nenhuma função para republicar). As duas migrations já estão aplicadas. Sem elas o site continua funcionando: o Teste só não oferece as ordens por dificuldade e prazo, e as reações não aparecem. A primeira recria `list_qa_tasks()` com `difficulty_level` e `due_date`. A segunda cria `team_reactions` (RLS sem políticas: acesso só pelas funções), `profiles.reactions_enabled` e as quatro funções; o gatilho `team_reactions_keep_people` impede que `transfer_user_data` passe as reações de uma conta excluída para outra pessoa (elas somem com a conta). Tela: `sortQa` e `qaSortOptions` em `src/lib/qa.ts`; `TeamWeekPanel` e `TeamWeekButton` refeitos, com `groupHeadline` e `splitByProject` em `src/lib/team-week.ts`; `src/lib/reactions.ts`, `ReactionPicker` e `ReactionBurst` em `src/components/reactions/`; chave em `ProfileDialog`. Testes: `qa.test.ts`, `team-week.test.ts`, `reactions.test.ts`.

- **Resumo diário por e-mail para o dono do projeto** (migration `20261230000000_resumo_dono_projeto.sql`, rollback em `supabase/rollbacks/`; **publicar `project-owner-reports`**, nova função com `verify_jwt = false` no `config.toml`; o fluxo do n8n não muda). Tabelas `project_owner_reports` (por projeto: liga/desliga e `recipients` jsonb com nome e e-mail), `project_owner_report_settings` (linha única: `send_hour` 8 e `weekdays` seg a sex) e `project_owner_report_runs` (histórico; `trigger` cron/test, `status` sending/sent/failed/skipped), todas com RLS só Admin; índice único (projeto + `period_key` "owner:AAAA-MM-DD") para os envios do cron que estão enviando, enviados ou pulados, que impede e-mail em dobro. Agendamento pg_cron `project-owner-reports-hourly` (minuto 7, timeout de 120 s) com o segredo `team_reports_cron_secret`. Função: `supabase/functions/project-owner-reports/index.ts` (modos `cron`, `preview`, `test`; entrega ao webhook de `notification_settings` com `kind: sprintflow_project_owner_report`) e `format.ts` (parte pura: classifica Concluídas, Entregues para teste, Em andamento, Impedidas e Próximas, até `NEXT_LIMIT = 8`; reusa `dailyPeriod`, `pctWithTesting` e `IMPEDIMENT_LABELS` de `team-reports/format.ts`). Tela: `OwnerReportFields` (Editar projeto, só Admin), `OwnerScheduleDialog` (Disparos), `src/lib/project-owner-reports.ts` (+ `src/test/project-owner-reports.test.ts` e `project-owner-reports-ui.test.ts`).

- **Disparos: dias inteiros, Aguardando QA e planning vigente** (migration `20261229000000_disparos_ajustes.sql`, rollback em `supabase/rollbacks/`; **republicar `team-reports`**). A migration só reagenda `team-reports-hourly` com `timeout_milliseconds` de 120000 (antes 30 s, menos que os 45 s da espera pelo n8n mais o PDF). A função passa a gravar a tentativa antes de enviar e a atualizar para `sent`/`failed` quando o n8n responde. `format.ts` e `index.ts`: período do diário em dias inteiros de Brasília desde o último dia de envio marcado, "Horas das tarefas concluídas", atrasadas sem impedidas nem backlog, seção *Aguardando QA*, `INACTIVE_PERSON` ("Sem responsável ativo"), crédito para o responsável e não para quem aprovou; o semanal usa a sprint e as datas do planning vigente, *Testando* vale metade, o PDF mostra "N entregas na semana" (`weekly-pdf.ts`); toda consulta que pode passar de 1000 linhas é paginada (`fetchAllPages`). Botão **Prévia** nos cartões de Disparos. Testes: `team-reports-format.test.ts`, `weekly-progress.test.ts`, `weekly-pdf.test.ts`.

- **Teste (QA), arrastar no quadro e planilha na planning** (migrations `20261227000000_qa_teste.sql` e `20261228000000_qa_arrastar.sql`, rollbacks em `supabase/rollbacks/`; **republicar `planning-ai`**, por causa da planilha). `profiles.is_qa`, `is_qa()`, `set_user_qa()`; colunas `roadmap_items.qa_*` (só as funções do QA as alteram, `roadmap_item_qa_guard`); entrar em *Testando* exige minutos gastos e põe a atividade na fila (`waiting`); *Testando* → *Concluído* só por QA, Admin ou sistema/endpoint; a trava da semana fechada deixa passar as ações do QA (`sprintflow.qa_action`); avisos `qa_testing`, `qa_approved` e `qa_rejected` (constraint de tipos de `notifications` ampliada; seguem o e-mail dos avisos de sempre); RPCs `list_qa_tasks`, `qa_start_test`, `qa_approve`, `qa_reject` e, na segunda migration, `qa_stop_test` e `qa_reopen`; `project_card_stats` ganha `sprint_testing`; `hall_of_fame_data` credita quem fez a atividade; o QA enxerga (SELECT) o que já passou pelo teste. Atividades que já estavam em *Testando* entram na fila sem aviso. Tela: `src/pages/QaPage.tsx` (rota `/teste`), `src/components/qa/QaProjectCard.tsx`, `PartialDoneBadge.tsx`, `src/components/TestingProgressBar.tsx`, `src/lib/qa.ts` (`qaMoveAction`, `progressWithTesting`, `completionUnits`), `src/hooks/useIsQa.ts`, `src/hooks/useReturnTo.ts` (`?voltar=`), coluna QA em `AdminPanel`, faixas no `KanbanBoard`, `TaskDetailModal`, `MyTasks` (+ `src/test/qa.test.ts`). Planilha: `src/components/planning/SpreadsheetImportDialog.tsx` e `src/lib/spreadsheet.ts` (leitor de .xlsx e .csv sem biblioteca, mapeia as colunas Pessoa/Projeto/Atividade/Tempo/Prioridade/Tipo/Detalhes; vira uma parte de texto do cartão da pauta; a instrução nova em `planning-ai/logic.ts` manda a IA criar uma atividade por linha quando a parte começa com "PLANILHA:") (+ `src/test/spreadsheet.test.ts`, `planning-ai.test.ts`).

- **Planning com datas editáveis, Novo usuário pelo Admin e filtro Pessoa** (migration `20261226000000_planning_datas.sql`, rollback em `supabase/rollbacks/`; **republicar `admin-users`** e `planning-ai`; esta lê o `week_end` do planning em vez de somar 4 dias). `weekly_plannings` aceita início em qualquer dia e fim a partir do início, até 42 dias, com gatilho que impede dois plannings no mesmo dia; feriados viram datas (`days_off_dates`; `days_off` fica sem uso para o rollback); `planning_capacity.available_minutes` até 30240 min; `planning_week_label(início, fim)`; `set_planning_dates(id, início, fim)` (Admin, qualquer planning, ajusta a sprint da semana e as pendências); `start_planning` e `move_planning_week` aceitam qualquer início; `finalize_planning` titula a sprint com as datas reais; `team_weeks`, `team_week`, `report_bug` e `my_week` pelo intervalo real (até o domingo da semana do fim). Tela: `EditPlanningDatesDialog`, `DaysOffPicker`, `StartPlanningCard` (semana pronta ou datas livres), `src/lib/planning.ts` (`MAX_PLANNING_DAYS = 42`, `findOverlap`, `setPlanningDates`), `src/lib/work-capacity.ts`. `admin-users` ganha a ação `create_user` (e-mail e senha de no mínimo 6 caracteres, conta já confirmada, perfil Admin opcional; regras de `src/lib/new-user.ts`), com o botão `NewUserDialog` em Usuários; a tela de login perdeu o *Criar conta*. Filtro **Pessoa** (`PersonFilterSelect`, `src/lib/person-filter.ts`) no quadro da sprint, Roadmap, Diário, Bugs e Teste; o filtro de período das concluídas foi para a barra de cima. Botão Voltar no Backlog sem projeto e nos detalhes do projeto. Testes: `planning.test.ts`, `work-capacity.test.ts`, `new-user.test.ts`, `person-filter.test.ts`.

- **Menu mais enxuto + Meus projetos com fixados** (migration `20261225000000_projetos_fixados.sql`, rollback em `supabase/rollbacks/`; nenhuma função para republicar). Menu com 5 itens (`AppLayout`; cada item decide se a tela atual é dele, ex.: `/sprints` com projeto = Projetos, sem projeto = Planning/Sprints da equipe). Abas de seção em links (`src/components/SectionNav.tsx`, listas em `src/lib/sections.ts`): Relatórios, Configurações, Planning e Sprints · Roadmap dentro do projeto. Disparos saíram de Métricas para `/configuracoes/disparos` (`src/pages/Dispatches.tsx`; `/metricas?aba=disparos` redireciona). Banco: tabela `project_pins` (fixados de cada pessoa, com a ordem; RLS só os próprios; na criação, cada pessoa ganhou os 3 projetos ativos em que mais mexeu em 90 dias), `set_project_pins(ids)` (grava a lista na ordem) e `project_card_stats()` (SECURITY INVOKER: abertas, atrasadas, impedidas, último movimento e sprint em andamento por projeto — substitui as duas leituras de todas as tarefas). Tela `Dashboard`: Fixados (Bugs e Backlog sem projeto sempre, com qualquer filtro — `InboxProjectCard` — e os fixados, com estrela, arrastar e *Mover para antes/depois*), na linha das abas, à direita: busca, Só os meus/Todos (só Admin, lembrado no navegador), tipo, Equipe e Novo projeto; ordem fixa pelos mexidos por último, card sem "Responsável" calculado nem data de criação, Hall da Fama logo acima dos Fixados. Regras puras em `src/lib/project-pins.ts` (+ `src/test/project-pins.test.ts`). Saiu o botão *Minhas pendências* (repetia Minhas tarefas).

- **Minhas tarefas v2 + avisos por atividade** (migration `20261224000000_avisos_minhas_tarefas.sql`, rollback em `supabase/rollbacks/`; nenhuma função para republicar). `notifications.inbox_item_id` e tipos `planning_task` / `inbox_assigned`; `notify_person` (como `notify_user`, mas avisa também quem fez a ação); `finalize_planning` recriada com um aviso por tarefa da sprint da semana no lugar do aviso único `planning_week`; gatilho `inbox_items_notify_trg` (responsável novo ou trocado; quem anota para si não é avisado, salvo item do planning); `move_inbox_item_to_project` passa os avisos do item para a tarefa nova; `my_planned_drafts()` (atividades do planning em preparação da pessoa logada). Tela: `src/pages/MyTasks.tsx`, `src/lib/my-tasks.ts` (+ `src/test/my-tasks.test.ts`), `NotificationBell` (tipos novos e link do item), `InboxPage` (`?item=<id>` abre e destaca; `&mandar=1` abre o Mandar). Os e-mails dos avisos (se ligados) seguem o fluxo de sempre — com um aviso por atividade, chegam mais e-mails ao finalizar.

- **Backlog sem projeto + Trocar semana + Excluir usuário sem perder dados** (migration `20261221000000_backlog_sem_projeto.sql`, rollback em `supabase/rollbacks/`; **republicar `admin-users`**). Tabela `inbox_items` (todos leem; insere quem está logado; edita/exclui quem criou ou Admin). Funções: `send_drafts_to_inbox` e `pull_inbox_to_planning` (Admin), `move_inbox_item_to_project` (Admin, dono ou membro — `can_use_project`), `create_project_from_inbox`, `move_planning_week` (Admin, planning em preparação, recalcula `previous_planning_id` e as pendências) e `transfer_user_data(_from, _to)` (só `service_role`: passa toda coluna uuid do schema public com o id da conta, menos `user_roles`; repetidas são descartadas). Tela: `src/pages/InboxPage.tsx`, `src/lib/inbox.ts`, `ChangeWeekDialog`, botão no grupo *Projeto a definir* do `DraftsStep`, `upcomingWeeks` só oferece a semana atual na segunda e na terça. Scripts de dados de uma vez só em `supabase/scripts/` (planning de teste e contas antigas).
- **Semana do time** (migration `20261222000000_semana_do_time.sql`, rollback em `supabase/rollbacks/`; não altera dados). Funções `team_today()` (data de Brasília), `team_weeks()` (semanas em andamento/fechadas + a de hoje em preparação) e `team_week(_planning_id)` (sem id = semana de hoje; tarefas da sprint da semana, ou as atividades incluídas do planning em preparação; `can_open` = Admin, dono ou membro). Tela: `src/components/TeamWeekButton.tsx` (lazy no `AppLayout`), `TeamWeekPanel.tsx`, `src/lib/team-week.ts` (+ `src/test/team-week.test.ts`). O aviso de gravação (`RecordingPill`) subiu para ficar acima do botão.
- **Bugs** (migration `20261223000000_bugs.sql`, rollback em `supabase/rollbacks/`; **republicar `dev-tasks-sync`**). `roadmap_items.kind` (`task` | `bug`, padrão `task`; índice parcial dos bugs). `report_bug(...)` (SECURITY DEFINER; `can_use_project`; sprint da semana > sprint em andamento do projeto > backlog; `done` exige minutos; responsável entra na equipe). `list_bugs()` (todos os bugs, básico para todos; descrição só para quem é do projeto). `team_week` recriada devolvendo `kind`. Quadro: `src/pages/BugsPage.tsx`, card `src/components/bugs/BugsProjectCard.tsx`, `src/components/bugs/ReportBugDialog.tsx`, `src/hooks/useBugProjects.ts`, `src/lib/bugs.ts` (+ `src/test/bugs.test.ts`), `BugBadge` em `task-constants.tsx`; campo `bug` no `KanbanBoard`; escolha no `TaskCreateModal` e no `TaskDetailModal` (o antigo "Tipo" passou a se chamar **Área**).

**Mudanças locais, ainda não commitadas na `main`:**

- **Resumo e decisões por projeto + tarefas parecidas** (migration `20261220000000_planning_resumo_parecidas.sql`, rollback em `supabase/rollbacks/`; **republicar `planning-ai`**). Tabela `planning_meeting_notes` (um por projeto da pauta; `ai_summary`/`ai_decisions` da IA, `summary`/`decisions` editados — NULL = usar o da IA —, `edited_at` × `ai_updated_at` para o aviso de resumo novo; só Admin). `planning_drafts.similar_ignored uuid[]` guarda os "É outra". Na função, o esquema da resposta ganhou `resumo` e `decisoes` (blocos e junção, sem chamada extra); o resultado de cada bloco passou a ser `{atividades, resumo, decisoes}` (`blockReading` aceita o formato antigo); `finishJob` grava só os campos `ai_*` (`saveNotes`). Tela: `TopicNotes` no cartão da Reunião (`src/lib/meeting-notes.ts`); parecidas em `src/lib/similar.ts` (`findSimilar`, pura) + `fetchOpenTasks`, `linkExistingTask`, `ignoreSimilar` em `planning.ts`, linha amarela no `DeskRow`; PDF com `pdfNotes` e a seção *Resumo da reunião*. Etapa 3B.

- **Mesa de revisão das atividades** (sem migration nem edge function). A aba *Atividades* do planning (`DraftsStep`) agrupa por projeto na ordem da pauta, com seleção em lote (`BulkBar`), edição na linha (`DeskRow` e os seletores de `desk-pickers.tsx`) e a carga de cada pessoa ao lado (`LoadPanel`). Regras sem banco em `src/lib/review-desk.ts` (`groupDrafts`, `planDraftChange`, `batchUpdates`, `applyPatches`): mexer numa sugestão da IA conta como revisada, tarefa que já existe não muda de projeto nem de título e atualizações iguais vão ao banco numa chamada só. A tela muda na hora e volta atrás se o banco recusar. `deleteDrafts`, `restoreDrafts` (Desfazer) e `applyDraftBatches` em `src/lib/planning.ts`. A caixa de seleção (`ui/checkbox`) ganhou o estado parcial (traço). Gravação curta mostra segundos (`durationLabel`). Etapa A3.

- **Gravador da reunião dentro do SprintFlow** (migration `20261219000000_planning_gravador.sql`, rollback em `supabase/rollbacks/`; as edge functions não mudam). `planning_recordings.source` (`file` | `live`); `claim_audio_chunks` e o agendamento `planning-transcribe` passam a pegar pedaços de gravação ainda `uploading`, então a transcrição corre durante a reunião (a gravação só fecha quando vai para `queued`). Navegador: `src/lib/audio/live-capture.ts` (microfone + aba do Meet num AudioWorklet a 16 kHz), `chunker.ts` (pedaços de 5 min com 2 s de sobreposição), `encode.ts` (Ogg Opus), `chunk-store.ts` (cópia em IndexedDB) e `src/lib/live-recorder.ts` (um gravador por página, fila de envio com nova tentativa a cada 15 s, Wake Lock, aviso ao fechar). Tela: `LiveRecorderBar`, `StartRecordingDialog`, `RecordingPill` (no `AppLayout`). Etapa A2.

- **Finalizar planning corrigido** (migration `20261218000000_planning_finalizar_corrige.sql`, rollback em `supabase/rollbacks/`). Em `finalize_planning` a variável do laço se chamava `d`, o mesmo apelido das consultas a `planning_drafts`; o PL/pgSQL lia `d.assignee_id` como campo da variável vazia e todo Finalizar falhava com *record "d" is not assigned yet*. A variável virou `dr`; a regra não muda. Junto: projeto fora da pauta só aparece se ainda tem parte ou gravação em andamento (um pedido antigo da IA não segura o cartão) e o Gemini padrão das atividades passa a ser `gemini-3.5-flash-lite` (republicar `planning-ai`).

- **Reunião por projeto e Gemini 3.5 Transcribe** (migration `20261217000000_planning_reuniao_por_projeto.sql`, rollback em `supabase/rollbacks/`, republicar `planning-transcribe` e `planning-ai`). `weekly_plannings.agenda` (uuid[], ordem da pauta). `planning_transcripts` deixa de ser uma por planning: ganha `id` (nova chave), `project_id` (nulo = Assuntos gerais), `recording_id` (única quando preenchida) e `created_at`; cada gravação, arquivo ou texto colado é uma parte. `planning_recordings.project_id` e `planning_ai_jobs.project_id`. `finish_recording_if_ready` insere a parte do projeto. Nova `planning_ai_due()` (só `service_role`): projetos com transcrição mais nova que o último pedido da IA, parados há 30 s e sem gravação subindo; o agendamento `planning-ai` também roda quando ela tem linhas. Pedaços de áudio passam de 10 para 5 minutos (`CHUNK_SECONDS = 300`). Tela: `TranscriptStep`, `MeetingTopicCard`, `RecordingRow`, `TranscriptViewer` e `src/lib/meeting.ts` (saem `RecordingPanel` e `AiSuggestPanel`). Etapa A1.

- **IA monta as atividades** (migration `20261216000000_planning_ia_atividades.sql`, edge function `planning-ai` com `index.ts` e `logic.ts`, rollback em `supabase/rollbacks/`). `ai_settings` ganha `plan_provider` / `plan_model` / `plan_base_url` / `plan_key_hint` (chave própria no vault `ai_plan_api_key`, `set_ai_plan_key`, lida só pela função via `ai_plan_key`). `planning_drafts` ganha `source` (manual/ai), `review_status` (pending/confirmed), `ai_evidence`, `ai_timestamp`, `ai_note`, `ai_job_id`. Tabelas `planning_ai_jobs` e `planning_ai_blocks` (só leitura para o Admin), `claim_ai_block`, segredo `planning_ai_cron_secret` e agendamento `planning-ai`. `finalize_planning` recusa sugestão ainda a revisar. Etapa 3A do Planning semanal.

- **Planning: responsável livre** (migration `20261215000000_planning_responsavel_livre.sql`, rollback em `supabase/rollbacks/`). `finalize_planning` deixa de recusar responsável fora do projeto: antes de criar as tarefas, insere em `project_members` quem vai trabalhar num projeto de que não participa (só contas ativas) e devolve `joined`. Na tela, `draftIssues` não aponta mais "fora do projeto"; `joinsProject` / `projectJoins` mostram o selo e a lista no Finalizar.

- **Gravação da reunião transcrita pela IA** (migration `20261214000000_planning_gravacao.sql`, edge function `planning-transcribe`, rollback em `supabase/rollbacks/`). Tabela `ai_settings` (linha única, só Admin; começa desligada), chave no vault (`ai_transcribe_api_key`, gravada por `set_ai_transcribe_key`, lida só pela função via `ai_transcribe_key`), bucket privado `planning-audio` (só `audio/ogg`, até 25 MB por arquivo, só Admin), tabelas `planning_recordings` e `planning_audio_chunks` (fila), funções `claim_audio_chunks` e `finish_recording_if_ready`, segredo `planning_transcribe_cron_secret` e agendamento `planning-transcribe`. Preparo do áudio no navegador sem biblioteca: `src/lib/audio/` (leitor de MP4 que só lê o índice e as amostras de áudio, WAV/MP3, troca de taxa, Ogg Opus com CRC próprio). MP4 fragmentado (gravado por MediaRecorder) ainda não é lido. Etapa 2B do Planning semanal.

- **Transcrição da reunião e PDF da ata** (migration `20261213000000_planning_transcricao.sql`, rollback em `supabase/rollbacks/`). Tabela `planning_transcripts` (uma por planning, `source` paste/file/audio, só Admin; apagar o planning apaga o texto). Leitura de .txt/.vtt/.docx em `src/lib/transcript.ts` (o .docx é aberto como zip com `DecompressionStream`). PDF gerado no navegador com pdf-lib (`src/lib/planning-pdf.ts`), reaproveitando as fontes e a marca de `supabase/functions/team-reports/pdf-assets.ts`; o gerador só é baixado quando alguém pede o PDF (pacote separado de ~1,2 MB). Etapa 2A do Planning semanal.

- **Minha semana e semana fechada** (migration `20261212000000_minha_semana_trava.sql`, rollback em `supabase/rollbacks/`). Funções `my_week()` (planning em andamento e horas da pessoa logada, sem abrir as tabelas do planning), `closed_week_of_sprint()` e `admin_adjust_closed_task()` (só Admin, motivo obrigatório). Gatilho `roadmap_item_closed_week_guard_trg` (BEFORE UPDATE/DELETE, roda antes dos outros pela ordem alfabética) trava status, tempos e sprint das tarefas de semana fechada para quem não é Admin; Admin precisa de justificativa (`sprintflow.reason`); sem usuário logado passa. `track_task_events` passa a guardar a justificativa também nas mudanças de status, tempo gasto e estimativa. Etapa 1D do Planning semanal.

- **Planning semanal** (migration `20261211000000_planning_semanal.sql`, rollback em `supabase/rollbacks/`). Tabelas `weekly_plannings` (uma por semana; `preparing` → `active` → `closed`), `planning_drafts` (`new`, `existing`, `carryover` com `decision` include/backlog) e `planning_capacity` (horas só desta semana), todas só Admin; rascunho só muda com o planning em preparação. Funções `start_planning`, `sync_planning_carryover` e `finalize_planning` (tudo ou nada: `create_team_sprint`, `complete_sprint` da semana anterior, tarefas com justificativa em `sprintflow.reason`, avisos). `track_roadmap_item` passa a marcar `added_after_sprint_start` nas sprints de planning pelo `finalized_at`. Aviso novo `planning_week` (o e-mail usa o fluxo de sempre, sem republicar nada). Tela `/planning` (Etapa 1C).
- **Mensagens de erro**: as frases das regras do banco (códigos 23514, 42501, P0001, P0002, 22023) aparecem como foram escritas, em vez de "Algum valor informado não é válido". Mensagens técnicas do Postgres continuam escondidas (`src/lib/errors.ts`).

- **Jornada das pessoas** (migration `20261210000000_jornada_pessoas.sql`, rollback em `supabase/rollbacks/`). Colunas `profiles.work_minutes_per_day` (padrão 480) e `profiles.work_days` (ISO, 1 = segunda; padrão seg a sex) e função `set_work_capacity` (só Admin). A pessoa continua mudando só apelido e foto. O total da semana é calculado (`weeklyCapacityMinutes` em `src/lib/work-capacity.ts`), descontando feriados/folgas quando o Planning informar. Etapa 1B do Planning semanal.

- **Sprints antigas para revisar** (migration `20261209000000_sprints_antigas.sql`, rollback em `supabase/rollbacks/`). Tabela `app_settings` (linha única; todos leem, só Admin muda; `stale_sprint_months` começa em 3), colunas `sprints.review_kept_at`/`review_kept_by` (decisão de manter), `delete_sprint` passa a recusar sprint com tarefa concluída e função `review_old_sprints(_action, _sprint_ids, _justification)` para encerrar (`complete_sprint` + abertas ao backlog com o motivo), excluir ou manter várias de uma vez. Etapa 1A do Planning semanal. Sem a migration a tela de sprints continua abrindo, mas os botões do bloco de revisão falham: aplique a migration antes de publicar.

- **Impedimentos — Fase 1** (migration `20261202000000_impedimentos.sql`, rollback em `supabase/rollbacks/`). Status `blocked` (*Impedida*), tabela `task_impediments`, funções de sinalizar e resolver, coluna nova no quadro e no Diário, seção no detalhe da tarefa, grupo em *Minhas tarefas*, contagem nas Métricas e linha 🚫 no texto do resumo diário (os números enviados ao n8n não mudam). Aplicar a migration **antes** de publicar o frontend. 
- **Sprint da equipe** (migration `20261208000000_sprints_equipe.sql`, rollback em `supabase/rollbacks/`). Tabela `sprint_projects` (projetos de cada sprint; `sprints.project_id` vira o projeto principal), acesso pela sprint quando a pessoa participa de qualquer projeto dela (`can_access_sprint`), funções `create_team_sprint`, `set_sprint_projects` e `delete_sprint`, `complete_sprint` com vários projetos (agora `SECURITY DEFINER`, com checagem de acesso), regra de entrada na sprint pelo projeto e `portfolio_projects` contando por projeto. As edge functions `dev-tasks-sync` e `team-reports` buscam as sprints por `sprint_projects` e precisam ser republicadas depois da migration.
- **Movimentações** (migration `20261207000000_movimentacoes.sql`, rollback em `supabase/rollbacks/`). Tabela `task_events` (sem chave estrangeira para a tarefa, de propósito), gatilhos `task_events_trg`, `task_impediment_events_trg` e `roadmap_item_sprint_move_guard_trg`, função `move_task_to_sprint` (a justificativa vai em `sprintflow.reason` só durante a transação) e `complete_sprint` com justificativa automática. O histórico antigo de criação e coluna foi copiado. Fase 1 do cadastro de sprints; a Fase 2 é a sprint da equipe com vários projetos.
- **E-mail dos avisos** (migrations `20261205000000_email_avisos.sql` e `20261206000000_email_avisos_n8n.sql`, edge function `notifications-email`, fluxo `n8n/sprintflow-avisos-email.workflow.json`, rollback em `supabase/rollbacks/`). O envio é pelo n8n (`notification_settings.webhook_url` e `webhook_secret`, header `x-sprintflow-secret`). Tabela `notification_settings` (linha única, só Admin; e-mail começa desligado), colunas `email_status`/`email_error` nos avisos, segredo `notifications_email_cron_secret` no vault e o agendamento `notifications-email`. A função precisa ser publicada no Supabase.
- **Avisos e impedimento com pessoa/tarefa** (migration `20261204000000_avisos_impedimentos.sql`, rollback em `supabase/rollbacks/`). Tabela `notifications` (só o dono lê e marca como lido; o app não cria avisos), sino no topo, pessoa e tarefa ligada no impedimento. `email_sent_at` fica reservado para o envio por e-mail. Aplicar a migration **antes** de publicar o frontend.
- **Impedimentos — Fase 2** (migration `20261203000000_impedimentos_demanda.sql`, rollback em `supabase/rollbacks/`). O impedimento pode gerar uma demanda no backlog do projeto, atribuída a um membro, com link clicável nos dois sentidos; concluir a demanda resolve o impedimento sozinho. Aplicar a migration **antes** de publicar o frontend.
- **Tempo apontado em minutos** (migration `20261201000000_minutos_apontados.sql`, rollback em `supabase/rollbacks/`). Colunas `actual_minutes` e `estimated_minutes`, conversão do que já existia (2,5 h → 150 min) e o gatilho que mantém minutos e horas iguais. Ordem do deploy: **aplicar a migration antes** de publicar o frontend novo; o site antigo continua funcionando com ela, porque o gatilho converte as horas que ele grava. Disparos do WhatsApp e dados do n8n seguem lendo e enviando horas; só o texto da mensagem passou a escrever "7h 30min".
- **Meu perfil** (clique na sua foto/nome no topo): apelido e foto. O apelido substitui o e-mail no app inteiro e nos relatórios do WhatsApp; a foto é reduzida para 256×256 no navegador e vai para o bucket público `avatars`, na pasta de cada pessoa. Precisa da migration `20261104000000_profile_nickname_avatar.sql`.
- **Tela Métricas** (`/metricas`) e o item no menu.
- **Relatórios automáticos**:
  - edge function `team-reports`;
  - migration `20261021000000_team_reports.sql`, que cria as tabelas, o segredo no Vault e o agendamento no pg_cron;
  - fluxo do n8n em `n8n/`.

  A migration também repõe as políticas do histórico de atividades, que estava vazio no app.
- **Hall da Fama** em Projetos e **Disputa** no quadro da sprint, com os troféus revistos em `src/lib/sprint-trophies.ts` e `src/lib/trophy-data.ts`.
- **Onda 1 do benchmarking** (`reports/Benchmarking gestão ágil SprintFlow.md`), com a migration `20261126000000_onda1_fundacao.sql`. Em `supabase/rollbacks/` ficam a checagem prévia (`_precheck`), o ensaio que roda tudo e desfaz (`_dryrun`) e o rollback (`_rollback`):
  - **Chave da tarefa** (`PC-12`): cada projeto ganha um prefixo gerado do nome (`projects.task_prefix`) e cada tarefa um número que nunca se repete (`roadmap_items.task_number`, contado em `project_task_counters`). No detalhe da tarefa, a chave copia a si mesma e o ícone de branch copia `pc-12-titulo-da-tarefa`. O endpoint de IA devolve `key` em cada resultado.
  - **Datas do fluxo**: `started_at` (saiu de *A fazer*), `completed_at` e `status_changed_at`, gravadas pelo gatilho `track_roadmap_item` (o cliente não consegue escrever). Métricas mostra o **tempo de ciclo** (mediana do início à conclusão) ao lado do tempo médio.
  - **Regras de conclusão no banco**: só concluem o criador, o responsável, o dono do projeto ou da sprint, ou um Admin (`can_complete_roadmap_item`); concluir também exige a dependência concluída. O endpoint de IA (sem usuário logado) continua liberado, mas ainda precisa das horas.
  - **Encerrar sprint**: o menu da sprint abre um diálogo com o placar e o destino das tarefas abertas (outra sprint aberta, uma nova sprint criada ali, backlog ou ficar). A função `complete_sprint` grava `sprints.close_snapshot` e soma `carry_over_count` ("sobrou de N sprints"). O job `sprint-start-snapshot` (pg_cron, 00:05 de Brasília) grava `start_snapshot` no dia seguinte ao início, e `added_after_sprint_start` marca o que entrou depois.
  - **Tarefa parada**: 3+ dias sem trocar de status em *Fazendo*/*Testando*. O cartão desbota com "Parada há Nd" e o resumo diário do WhatsApp mostra ⏸️ primeiro.
  - **Minhas tarefas** (`/minhas-tarefas`): tudo que está com você em todos os projetos (atrasadas, impedidas, em andamento, a fazer, concluídas na semana). Clicar abre a tarefa no quadro (`?task=`).

**Desligado ou incompleto no código:**

- **Mascotes de projeto.** Estão prontos, mas desligados (`MASCOTS_ENABLED = false` em `src/components/ProjectMascot.tsx`). A folha de sprites opcional é explicada em `public/sprites/README.md`.
- **Detalhes do projeto** (`/project/:projectId`) mostra só "Em construção".
