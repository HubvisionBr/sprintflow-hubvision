# SprintFlow

Estou planejando criar um app com autenticação e gestão de roadmap e sprints usando Supabase.

Objetivo:
Definir a melhor estrutura antes de começar a implementar.

Escopo:
- Tela de login
- Integração com Supabase (auth + database)
- CRUD de roadmap
- CRUD de sprints
- Associação de itens do roadmap com sprints

Tarefa:
Liste 3 formas de estruturar esse app (arquitetura, organização de páginas, fluxo de autenticação e integração com Supabase).

Para cada opção:
- Descreva como ficariam as rotas (ex: `/login`, `/dashboard`, `/roadmap`, `/sprints`)
- Como o Supabase seria utilizado (auth, tabelas, relacionamento)
- Nível de complexidade (baixo, médio, alto)
- Riscos ou possíveis problemas

No final:
- Indique a opção mais simples e confiável para começar
- Justifique a escolha

Guardrails:
- Não gerar código ainda
- Priorizar simplicidade e baixo risco de bugs
- Considerar boas práticas de segurança (não expor secrets no front)

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://sprintflow-hubvision.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/15ab3477-cad6-4b2d-b322-0062ecfcce87).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
