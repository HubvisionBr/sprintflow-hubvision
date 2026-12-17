/**
 * Regras da IA que monta as atividades do planning (sem rede: testadas no Vitest).
 *
 *   - corta a transcrição em blocos de ~30 min de conversa;
 *   - monta o pedido para a IA (português) com o esquema de resposta;
 *   - lê a resposta (JSON), arruma os campos;
 *   - casa projeto e pessoa com o que existe na plataforma (a IA só escreve nomes; quem
 *     decide o id é este código, e na dúvida fica "a definir" com uma observação);
 *   - tira repetidas quando a IA não consegue juntar;
 *   - na mesma leitura, o resumo e as decisões da conversa (vão para a aba Reunião e a ata).
 */

export type Provider = "openai" | "google" | "anthropic" | "openai_compatible";

export const DEFAULT_PLAN_MODEL: Record<Provider, string> = {
  openai: "gpt-4.1-mini",
  google: "gemini-3.5-flash-lite",
  anthropic: "claude-opus-5-5",
  openai_compatible: "",
};

export type Person = { id: string; name: string; email: string | null };
export type Project = { id: string; name: string };

export type Activity = {
  titulo: string;
  descricao: string;
  projeto: string;
  responsavel: string;
  tempo_minutos: number;
  prioridade: "baixa" | "media" | "alta" | "critica";
  tipo: "" | "BE" | "FE" | "DB" | "N8N";
  trecho: string;
  horario: string;
};

/** O que a IA devolve de cada leitura: as atividades, o resumo e as decisões da conversa. */
export type Reading = { atividades: Activity[]; resumo: string; decisoes: string[] };

/** Esquema da resposta (todos os campos obrigatórios: vazio/0 = "não foi dito"). */
export const ACTIVITY_SCHEMA = {
  type: "object",
  properties: {
    atividades: {
      type: "array",
      items: {
        type: "object",
        properties: {
          titulo: { type: "string" },
          descricao: { type: "string" },
          projeto: { type: "string" },
          responsavel: { type: "string" },
          tempo_minutos: { type: "integer" },
          prioridade: { type: "string", enum: ["baixa", "media", "alta", "critica"] },
          tipo: { type: "string", enum: ["", "BE", "FE", "DB", "N8N"] },
          trecho: { type: "string" },
          horario: { type: "string" },
        },
        required: ["titulo", "descricao", "projeto", "responsavel", "tempo_minutos", "prioridade", "tipo", "trecho", "horario"],
        additionalProperties: false,
      },
    },
    resumo: { type: "string" },
    decisoes: { type: "array", items: { type: "string" } },
  },
  required: ["atividades", "resumo", "decisoes"],
  additionalProperties: false,
} as const;

// ------------------------------------------------------------
// Texto
// ------------------------------------------------------------

export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Corta a transcrição em blocos de até ~maxChars, sempre no fim de uma linha. */
export function splitBlocks(text: string, maxChars = 24_000) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  let cur: string[] = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length + 1 > maxChars && cur.length) {
      blocks.push(cur.join("\n").trim());
      cur = [];
      size = 0;
    }
    // Linha gigante (texto colado sem quebras): corta em pedaços.
    if (line.length > maxChars) {
      for (let i = 0; i < line.length; i += maxChars) blocks.push(line.slice(i, i + maxChars));
      continue;
    }
    cur.push(line);
    size += line.length + 1;
  }
  if (cur.join("").trim()) blocks.push(cur.join("\n").trim());
  return blocks.filter(Boolean);
}

// ------------------------------------------------------------
// Pedidos para a IA
// ------------------------------------------------------------

export type PromptContext = {
  weekLabel: string;
  notes: string | null;
  projects: Project[];
  people: Person[];
  /** Títulos que já estão no planning (manuais, confirmados, pendências): não repetir. */
  existingTitles: string[];
  /**
   * De que parte da pauta é esta transcrição: um projeto ({ project }), os Assuntos gerais
   * ({ project: null }) ou a reunião inteira (sem topic, pedidos antigos).
   */
  topic?: { project: Project | null };
};

/** Junta as partes da transcrição de um projeto (gravações, textos colados, arquivos), em ordem. */
export function joinParts(parts: { content: string; file_name?: string | null }[]) {
  if (parts.length === 1) return parts[0].content;
  return parts
    .map((p, i) => `--- Parte ${i + 1}${p.file_name ? ` (${p.file_name})` : ""} ---\n${p.content.trim()}`)
    .join("\n\n");
}

export const SYSTEM_PROMPT =
  "Você ajuda o Time Inovação da Hubvision a montar o planejamento da semana a partir da transcrição da reunião de planning. " +
  "Seu trabalho é listar as ATIVIDADES COMBINADAS para a semana: coisas que alguém vai fazer. " +
  "Não invente: só o que foi dito. Ignore conversa solta, opiniões, avisos e o que ficou explicitamente para depois. " +
  "Escreva em português do Brasil. Título curto e claro, começando por um verbo (ex.: \"Ajustar a tela de login\"). " +
  "Descrição com o que foi dito de útil (critério, detalhe, prazo), em 1 a 3 frases. " +
  "Projeto e responsável: use exatamente um nome da lista recebida quando der para saber; se citaram alguém ou algo fora da lista, escreva o nome como foi falado; se não der para saber, deixe vazio. " +
  "Tempo em minutos só se alguém disse quanto tempo leva (\"umas 3 horas\" = 180); senão 0. " +
  "Prioridade \"media\", a não ser que tenham falado em urgência (\"alta\"/\"critica\") ou em algo sem pressa (\"baixa\"). " +
  "Tipo só se ficar claro (BE back-end, FE front-end, DB banco, N8N automação); senão vazio. " +
  "Em \"trecho\", copie a frase da transcrição que mostra o combinado (curta, até 200 letras) e, em \"horario\", o horário dela no formato [hh:mm:ss] se existir. " +
  "Não repita atividades da lista \"já no planning\". " +
  "Além das atividades, escreva em \"resumo\" o que foi conversado, em 2 a 5 frases objetivas (situação, problemas, próximos passos), " +
  "e em \"decisoes\" as decisões tomadas, uma por item, em frase curta (ex.: \"A entrega passa para sexta\"); lista vazia se nada foi decidido. " +
  "Resumo e decisões também só com o que foi dito. " +
  "PLANILHA: se a parte começar com \"PLANILHA:\" (ou tiver linhas no formato \"[Linha N] Coluna: valor | ...\"), não é conversa: cada linha é uma atividade JÁ PLANEJADA. " +
  "Crie uma atividade por linha (junte só linhas exatamente iguais). Título a partir da coluna Atividade, começando por um verbo e mantendo o sentido. " +
  "Responsável e projeto vêm das colunas Pessoa e Projeto, com o nome exato das listas recebidas. " +
  "tempo_minutos vem da coluna Tempo: horas viram minutos (\"1h30\" = 90; \"2,5\" horas = 150); se o cabeçalho disser minutos, use como está. " +
  "Prioridade e tipo vêm das colunas, se existirem. Em \"trecho\" copie o texto da linha e deixe \"horario\" vazio (\"\"). " +
  "Para planilhas, o resumo diz em 1 frase do que se trata e as decisões ficam vazias. " +
  "Responda só com o JSON pedido.";

function contextText(ctx: PromptContext) {
  const people = ctx.people.map((p) => `- ${p.name}${p.email ? ` (${p.email.split("@")[0]})` : ""}`).join("\n");
  const projects = ctx.projects.map((p) => `- ${p.name}`).join("\n");
  const existing = ctx.existingTitles.length ? ctx.existingTitles.map((t) => `- ${t}`).join("\n") : "- (nada ainda)";
  const topic = !ctx.topic
    ? null
    : ctx.topic.project
      ? `Esta parte da reunião é a pauta do projeto "${ctx.topic.project.name}": as atividades são desse projeto, ` +
        "a não ser que falem claramente de outro projeto da lista."
      : "Esta parte da reunião são os assuntos gerais (fora da pauta dos projetos): use o projeto só se for dito.";
  return [
    `Semana: ${ctx.weekLabel}.${ctx.notes ? ` Objetivo da semana: ${ctx.notes}.` : ""}`,
    ...(topic ? [topic] : []),
    `Projetos:\n${projects || "- (nenhum)"}`,
    `Pessoas da equipe (nome e apelido do e-mail):\n${people || "- (ninguém)"}`,
    `Já no planning (não repetir):\n${existing}`,
  ].join("\n\n");
}

export function blockPrompt(ctx: PromptContext, block: string, idx: number, total: number) {
  return (
    `${contextText(ctx)}\n\n` +
    `Transcrição — parte ${idx + 1} de ${total}:\n<<<\n${block}\n>>>\n\n` +
    'Responda com {"atividades": [...], "resumo": "...", "decisoes": [...]} sobre o que foi combinado e conversado NESTA parte.'
  );
}

export function mergePrompt(ctx: PromptContext, candidates: Activity[], notes: { resumo: string; decisoes: string[] }[] = []) {
  const partNotes = notes
    .map((n, i) => ({ parte: i + 1, resumo: n.resumo, decisoes: n.decisoes }))
    .filter((n) => n.resumo || n.decisoes.length);
  return (
    `${contextText(ctx)}\n\n` +
    "Abaixo estão as atividades achadas em cada parte da reunião. Junte as que são o MESMO trabalho " +
    "(mesmo assunto, ainda que com palavras diferentes) numa só: fique com o título mais claro, junte as descrições, " +
    "mantenha o responsável e o projeto quando forem os mesmos (se divergirem, use o citado por último), o maior tempo dito, " +
    "a prioridade mais alta e o trecho mais explícito. Não crie nada novo.\n\n" +
    `Atividades:\n${JSON.stringify({ atividades: candidates })}\n\n` +
    (partNotes.length
      ? "Junte também os resumos das partes num resumo só (2 a 5 frases) e as decisões numa lista sem repetidas " +
        `(se duas partes divergem, vale a última):\n${JSON.stringify(partNotes)}\n\n`
      : "") +
    'Responda com {"atividades": [...], "resumo": "...", "decisoes": [...]}.'
  );
}

// ------------------------------------------------------------
// Resposta
// ------------------------------------------------------------

/** Lê JSON mesmo vindo dentro de ```json … ``` ou com texto em volta. */
export function parseJsonLoose(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error("A IA não devolveu um JSON válido.");
  }
}

const PRIORITIES: Record<string, Activity["prioridade"]> = {
  baixa: "baixa",
  low: "baixa",
  media: "media",
  medium: "media",
  normal: "media",
  alta: "alta",
  high: "alta",
  critica: "critica",
  critical: "critica",
  urgente: "critica",
};

/** Arruma uma atividade vinda da IA (campos faltando, tipos errados). */
export function normalizeActivity(raw: unknown): Activity | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const titulo = str(r.titulo, 200);
  if (titulo.length < 3) return null;
  const minutes = Number(r.tempo_minutos);
  const tipo = str(r.tipo).toUpperCase();
  return {
    titulo,
    descricao: str(r.descricao),
    projeto: str(r.projeto, 200),
    responsavel: str(r.responsavel, 200),
    tempo_minutos: Number.isFinite(minutes) && minutes > 0 && minutes <= 60 * 80 ? Math.round(minutes) : 0,
    prioridade: PRIORITIES[fold(str(r.prioridade))] ?? "media",
    tipo: (["BE", "FE", "DB", "N8N"].includes(tipo) ? tipo : "") as Activity["tipo"],
    trecho: str(r.trecho, 300),
    horario: (str(r.horario).match(/\d{1,2}:\d{2}(?::\d{2})?/) ?? [""])[0],
  };
}

export function readActivities(json: unknown): Activity[] {
  const list = json && typeof json === "object" ? (json as { atividades?: unknown }).atividades : null;
  if (!Array.isArray(list)) return [];
  return list.map(normalizeActivity).filter((a): a is Activity => !!a);
}

/** Decisões sem vazias e sem repetidas (comparando sem acento/maiúscula). */
function cleanDecisions(list: unknown[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const d of list) {
    const s = typeof d === "string" ? d.trim().replace(/^(?:[-•*]|\d+[.)])\s*/, "").slice(0, 400) : "";
    const k = fold(s);
    if (k.length < 3 || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out.slice(0, 30);
}

/** Lê a resposta inteira: atividades, resumo e decisões (o que faltar fica vazio). */
export function readReading(json: unknown): Reading {
  const r = json && typeof json === "object" ? (json as { resumo?: unknown; decisoes?: unknown }) : {};
  return {
    atividades: readActivities(json),
    resumo: typeof r.resumo === "string" ? r.resumo.trim().slice(0, 3000) : "",
    decisoes: Array.isArray(r.decisoes) ? cleanDecisions(r.decisoes) : [],
  };
}

/**
 * Resultado guardado de um bloco: antes era só a lista de atividades; agora é a leitura
 * inteira. Aceita os dois formatos (blocos lidos antes da atualização).
 */
export function blockReading(result: unknown): Reading {
  if (Array.isArray(result)) return { atividades: result as Activity[], resumo: "", decisoes: [] };
  if (result && typeof result === "object") {
    const r = result as Partial<Reading>;
    return {
      atividades: Array.isArray(r.atividades) ? r.atividades : [],
      resumo: typeof r.resumo === "string" ? r.resumo : "",
      decisoes: Array.isArray(r.decisoes) ? r.decisoes.filter((d): d is string => typeof d === "string") : [],
    };
  }
  return { atividades: [], resumo: "", decisoes: [] };
}

/** Junta resumo e decisões das partes sem IA (quando a junção da IA não roda ou falha). */
export function joinNotes(notes: { resumo: string; decisoes: string[] }[]) {
  return {
    resumo: notes
      .map((n) => n.resumo.trim())
      .filter(Boolean)
      .join("\n\n"),
    decisoes: cleanDecisions(notes.flatMap((n) => n.decisoes)),
  };
}

// ------------------------------------------------------------
// Casar nomes com o que existe
// ------------------------------------------------------------

/** Projeto pelo nome (exato, depois contido). Nome ambíguo ou desconhecido: null. */
export function matchProject(name: string, projects: Project[]) {
  const q = fold(name);
  if (!q) return null;
  const exact = projects.filter((p) => fold(p.name) === q);
  if (exact.length === 1) return exact[0];
  const partial = projects.filter((p) => {
    const n = fold(p.name);
    return n.includes(q) || (q.length >= 4 && q.includes(n));
  });
  return partial.length === 1 ? partial[0] : null;
}

/** Pessoa pelo nome falado: nome completo, apelido do e-mail ou primeiro nome (se único). */
/** Quem a IA pode sugerir: pessoas ativas e, se houver escolha, só os participantes do planning. */
export function planningPeople<T extends { id: string; is_active?: boolean | null }>(profiles: T[], participants?: string[] | null) {
  return profiles.filter((p) => p.is_active !== false && (!participants?.length || participants.includes(p.id)));
}

export function matchPerson(name: string, people: Person[]) {
  const q = fold(name);
  if (!q) return null;
  const keys = (p: Person) => {
    const n = fold(p.name);
    const mail = fold((p.email ?? "").split("@")[0].replace(/[._-]+/g, " "));
    return { n, mail, first: n.split(" ")[0], mailFirst: mail.split(" ")[0] };
  };
  const by = (test: (k: ReturnType<typeof keys>) => boolean) => people.filter((p) => test(keys(p)));
  for (const found of [
    by((k) => k.n === q || k.mail === q),
    by((k) => k.first === q || k.mailFirst === q),
    by((k) => q.length >= 3 && (k.n.startsWith(q) || k.n.split(" ").includes(q))),
  ]) {
    if (found.length === 1) return found[0];
    if (found.length > 1) return null; // ambíguo: melhor deixar a definir
  }
  return null;
}

/** Junta repetidas sem IA (mesmo título "dobrado"). */
export function dedupeByTitle(list: Activity[]) {
  const seen = new Map<string, Activity>();
  for (const a of list) {
    const k = fold(a.titulo);
    const prev = seen.get(k);
    if (!prev) seen.set(k, a);
    else {
      if (!prev.responsavel && a.responsavel) prev.responsavel = a.responsavel;
      if (!prev.projeto && a.projeto) prev.projeto = a.projeto;
      if (!prev.tempo_minutos && a.tempo_minutos) prev.tempo_minutos = a.tempo_minutos;
      if (a.descricao && !prev.descricao.includes(a.descricao)) prev.descricao = `${prev.descricao} ${a.descricao}`.trim();
    }
  }
  return [...seen.values()];
}

const PRIORITY_DB: Record<Activity["prioridade"], string> = { baixa: "low", media: "medium", alta: "high", critica: "critical" };

/**
 * Atividade → linha de rascunho, com projeto e pessoa casados e as observações.
 * Na pauta de um projeto, o projeto é o da pauta, a não ser que a IA tenha citado outro
 * projeto que existe (aí fica o citado, com uma observação).
 */
export function toDraft(a: Activity, ctx: { projects: Project[]; people: Person[]; topic?: { project: Project | null } }) {
  const scope = ctx.topic?.project ?? null;
  const matched = matchProject(a.projeto, ctx.projects);
  const project = matched ?? scope;
  const person = matchPerson(a.responsavel, ctx.people);
  const notes: string[] = [];
  if (scope && matched && matched.id !== scope.id) notes.push(`Falado na pauta do ${scope.name}`);
  if (a.projeto && !matched && !scope) notes.push(`Projeto citado: ${a.projeto}`);
  if (a.responsavel && !person) notes.push(`Responsável citado: ${a.responsavel}`);
  return {
    title: a.titulo,
    description: a.descricao || null,
    project_id: project?.id ?? null,
    assignee_id: person?.id ?? null,
    estimated_minutes: a.tempo_minutos > 0 ? a.tempo_minutos : null,
    priority: PRIORITY_DB[a.prioridade],
    task_type: a.tipo || null,
    ai_evidence: a.trecho || null,
    ai_timestamp: a.horario || null,
    ai_note: notes.length ? notes.join(" · ") : null,
  };
}
