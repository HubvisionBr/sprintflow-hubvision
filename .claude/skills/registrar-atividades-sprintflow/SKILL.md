---
name: registrar-atividades-sprintflow
description: Registra no SprintFlow (projeto SprintFlow, pelo endpoint dev-tasks-sync) as atividades feitas no desenvolvimento - funcionalidades, mudanças de lógica, correções, análises e documentação - com o tempo real gasto. Use quando o usuário pedir para registrar, lançar ou apontar as atividades/horas no SprintFlow, ou ao fechar uma entrega se ele pedir.
---

# Registrar atividades no SprintFlow

Lança no SprintFlow o que foi feito no projeto, uma tarefa por entrega, com o tempo
**real** gasto. Quem usa é o Jean (Admin, não técnico): fale simples, em português.

## Regras do usuário (não negociáveis)

1. **Mostrar antes de enviar.** Monte a lista (título, tipo, horas, status) e espere o
   "OK" dele. Nunca envie sem confirmação.
2. **Horas sinceras.** Use o tempo real, não o esforço "equivalente" de um dev manual:
   - estime pelo horário dos commits (`git log --format='%h %ad %s' --date=format:'%a %d/%m %H:%M'`)
     e pela conversa: intervalo entre um commit e o anterior, descontando pausas longas
     (almoço, noite);
   - inclua o tempo dele de testar, aplicar migrations e publicar funções;
   - **no máximo 3,5h por atividade**; a maioria fica entre 0,5h e 2,5h; arredonde de 0,5 em 0,5;
   - o total precisa caber no período real (ex.: segunda à tarde até quarta de manhã ≈ 18h).
3. **Sem duplicar.** O endpoint atualiza a tarefa que já tem o mesmo título no projeto.
   Antes de montar a lista, pergunte (ou confira na conversa) o que já foi registrado e
   só reenvie o que é novo, ou use exatamente o mesmo título para corrigir uma tarefa.
4. **A chave nunca vai para arquivo nem para o git.** Ela fica na variável de ambiente
   `SPRINTFLOW_DEV_TASKS_KEY`. Se não existir, peça para ele rodar uma vez
   `setx SPRINTFLOW_DEV_TASKS_KEY "..."` e reabrir o VS Code.

## Como montar cada tarefa

| Campo | Como preencher |
| :-- | :-- |
| `title` | O que foi entregue, curto, começando por substantivo ou verbo (ex.: "Sprint da equipe: uma sprint com vários projetos"). Igual ao assunto do commit quando houver. |
| `description` | 2 a 5 frases: o que mudou para quem usa, as regras principais, a migration / edge function envolvida e o commit. Termine com "Implementado com Claude Code." |
| `status` | `done` para o que já foi entregue; `backlog` para o que está planejado. |
| `actual_hours` | Horas reais gastas (obrigatório em `done`). A plataforma publicada ainda mostra horas. |
| `estimated_hours` | Só nas tarefas de `backlog`. |
| `priority` | `high` para funcionalidades e correções importantes; `medium` para ajustes e documentação. |
| `task_type` | `BE` (regras, funções, banco por trás), `FE` (telas), `DB` (migração/estrutura de dados) ou `N8N` (fluxos). Omita em análise e documentação. |
| `kind` | `bug` quando a atividade é a **correção de um erro**; `task` (ou omita) para o resto. Bug vai no projeto onde o erro aconteceu (ex.: HoraPoint), não no SprintFlow. |
| `difficulty_level` | `easy`, `medium` ou `hard`. |
| `assignee_email` | O e-mail do Jean (o mesmo de `author_email`). Use o e-mail **da conta dele no SprintFlow**, que não é o corporativo; se não estiver na memória, pergunte. |

Corpo do envio:

```json
{
  "project": "SprintFlow",
  "author_email": "<e-mail do Jean>",
  "tasks": [ { "title": "...", "description": "...", "status": "done", "actual_hours": 1.5, "priority": "high", "task_type": "FE", "difficulty_level": "medium", "assignee_email": "<e-mail do Jean>" } ]
}
```

`sprint` é opcional: só use se ele disser o nome de uma sprint do projeto.

## Passo a passo

1. Levante as entregas desde o último registro: `git log` na branch `dev` e a conversa
   (análises, desenhos e documentação também contam).
2. Monte a tabela (nº, tarefa, tipo, horas, status) com o total e mostre para ele.
3. Com o "OK", grave o JSON no diretório temporário da sessão (scratchpad), nunca no repositório.
4. Envie:
   ```
   node .claude/skills/registrar-atividades-sprintflow/enviar.mjs <arquivo.json>
   ```
   O script lê a chave de `SPRINTFLOW_DEV_TASKS_KEY` e mostra cada tarefa como
   criada, atualizada ou com erro.
5. Conte para ele o resultado (quantas criadas/atualizadas, total de horas) e, se houver
   erro, o motivo em português simples.

## Erros comuns

- **"Nenhum projeto encontrado"**: o nome precisa bater com o projeto (sem diferenciar
  maiúsculas). Pergunte o nome exato.
- **"Nenhum usuário encontrado com o e-mail"**: a pessoa precisa ter entrado no SprintFlow
  pelo menos uma vez.
- **"done precisa de actual_minutes"**: faltou `actual_hours` (ou `actual_minutes`) maior que 0.
- **401 Não autorizado**: chave errada ou trocada; peça a chave nova e o `setx` de novo.
