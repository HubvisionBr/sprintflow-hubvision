// Envia atividades para o SprintFlow pelo endpoint dev-tasks-sync.
//
// Uso:  node .claude/skills/registrar-atividades-sprintflow/enviar.mjs <arquivo.json>
//
// A chave vem da variável de ambiente SPRINTFLOW_DEV_TASKS_KEY (nunca fica no arquivo
// nem no git). O JSON segue o formato do endpoint:
//   { "project": "SprintFlow", "sprint": "opcional", "author_email": "...", "tasks": [ ... ] }
// O endpoint não duplica: tarefa com o mesmo título no projeto é ATUALIZADA.

import { readFileSync } from "node:fs";

const URL = "https://yebysppnnwvudnjyydra.supabase.co/functions/v1/dev-tasks-sync";

const file = process.argv[2];
if (!file) {
  console.error("Informe o arquivo JSON com as atividades.");
  process.exit(1);
}
const key = process.env.SPRINTFLOW_DEV_TASKS_KEY;
if (!key) {
  console.error('Falta a chave: rode  setx SPRINTFLOW_DEV_TASKS_KEY "..."  e abra o terminal de novo.');
  process.exit(1);
}

const payload = JSON.parse(readFileSync(file, "utf8"));
const total = payload.tasks?.length ?? 0;
const hours = (payload.tasks ?? []).reduce((s, t) => s + (t.actual_hours ?? (t.actual_minutes ?? 0) / 60), 0);
console.log(`Enviando ${total} atividade(s) para "${payload.project}" (${hours.toFixed(1)}h gastas)...`);

const res = await fetch(URL, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-api-key": key },
  body: JSON.stringify(payload),
});
const text = await res.text();
let body;
try {
  body = JSON.parse(text);
} catch {
  body = { raw: text };
}

if (!res.ok) {
  console.error(`Erro ${res.status}:`, body.error ?? body.raw ?? body);
  if (body.matches) console.error("Opções:", body.matches);
  process.exit(1);
}

const results = body.results ?? body.tasks ?? [];
const count = (r) => results.filter((x) => x.result === r).length;
if (body.project) console.log(`Projeto: ${body.project.name} (id ${body.project.id})${body.sprint ? ` · sprint ${body.sprint.title}` : " · sem sprint (backlog do projeto)"}`);
console.log(`Pronto: ${count("created")} criada(s), ${count("updated")} atualizada(s), ${count("error")} com erro.`);
for (const r of results) {
  const mark = r.result === "error" ? "ERRO" : r.result === "updated" ? "atualizada" : "criada";
  console.log(`- [${mark}]${r.key ? ` ${r.key}` : ""} ${r.title}${r.error ? ` -> ${r.error}` : ""}${r.id ? ` (id ${r.id})` : ""}`);
}
if (!results.length) console.log(JSON.stringify(body, null, 2));
if (count("error")) process.exit(2);
