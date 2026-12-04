import { describe, expect, it } from "vitest";
import { GENERAL, buildTopics, meetingText, moveInAgenda, topicState, topicText } from "@/lib/meeting";
import type { Transcript } from "@/lib/transcript";
import type { Recording } from "@/lib/recording";
import type { AiJob } from "@/lib/planning-ai";
import {
  blockPrompt,
  joinParts,
  toDraft,
  type Activity,
} from "../../supabase/functions/planning-ai/logic";
import { buildVocabulary, geminiBody, geminiText, modelIds } from "../../supabase/functions/planning-transcribe/providers";

const part = (over: Partial<Transcript>): Transcript => ({
  id: "t",
  planning_id: "pl",
  project_id: null,
  recording_id: null,
  source: "paste",
  file_name: null,
  content: "texto",
  created_by: null,
  created_at: "2026-12-07T10:00:00Z",
  updated_at: "2026-12-07T10:00:00Z",
  ...over,
});
const rec = (over: Partial<Recording>): Recording =>
  ({ id: "r", planning_id: "pl", project_id: null, file_name: "a.mp4", file_size: 1, status: "queued", created_at: "2026-12-07T10:00:00Z", ...over }) as Recording;
const job = (over: Partial<AiJob>): AiJob =>
  ({ id: "j", planning_id: "pl", project_id: null, status: "done", blocks_total: 1, created_at: "2026-12-07T11:00:00Z", ...over }) as AiJob;

const projectName = new Map([
  ["hp", "HoraPoint"],
  ["hv", "ProjectHV"],
  ["sf", "SprintFlow"],
]);

describe("pauta da reunião", () => {
  it("segue a ordem da pauta, mostra o que saiu dela e deixa os Assuntos gerais no fim", () => {
    const topics = buildTopics({
      agenda: ["hv", "hp"],
      projectName,
      parts: [part({ id: "a", project_id: "sf" }), part({ id: "b", project_id: "hp" }), part({ id: "c", project_id: null })],
      recordings: [],
      jobs: [],
    });
    expect(topics.map((t) => t.key)).toEqual(["hv", "hp", "sf", GENERAL]);
    expect(topics.map((t) => t.inAgenda)).toEqual([true, true, false, true]);
    expect(topics[3].name).toBe("Assuntos gerais");
    expect(topics[1].parts.map((p) => p.id)).toEqual(["b"]);
  });

  it("fora da pauta e sem conversa, o projeto some (mesmo com pedido antigo da IA)", () => {
    const topics = buildTopics({
      agenda: [],
      projectName,
      parts: [],
      recordings: [rec({ id: "velha", project_id: "hp", status: "done" })],
      jobs: [job({ project_id: "sf" })],
    });
    expect(topics.map((t) => t.key)).toEqual([GENERAL]);
  });

  it("partes em ordem, gravações abertas e o último pedido da IA de cada projeto", () => {
    const [hp] = buildTopics({
      agenda: ["hp"],
      projectName,
      parts: [part({ id: "2", project_id: "hp", created_at: "2026-12-07T10:30:00Z" }), part({ id: "1", project_id: "hp" })],
      recordings: [rec({ id: "done", project_id: "hp", status: "done" }), rec({ id: "open", project_id: "hp" })],
      jobs: [job({ id: "velho", project_id: "hp" }), job({ id: "novo", project_id: "hp", created_at: "2026-12-07T12:00:00Z" }), job({ id: "outro", project_id: "hv" })],
    });
    expect(hp.parts.map((p) => p.id)).toEqual(["1", "2"]);
    expect(hp.openRecordings.map((r) => r.id)).toEqual(["open"]);
    expect(hp.job?.id).toBe("novo");
  });

  it("estado de cada projeto", () => {
    const base = { parts: [] as Transcript[], openRecordings: [] as Recording[], job: null as AiJob | null };
    expect(topicState(base, true)).toBe("empty");
    expect(topicState({ ...base, openRecordings: [rec({ status: "uploading" })] }, true)).toBe("recording");
    expect(topicState({ ...base, openRecordings: [rec({ status: "queued" })] }, true)).toBe("transcribing");
    expect(topicState({ ...base, openRecordings: [rec({ status: "error" })] }, true)).toBe("error");
    const withText = { ...base, parts: [part({ updated_at: "2026-12-07T10:00:00Z" })] };
    expect(topicState(withText, true)).toBe("waiting_ai");
    expect(topicState(withText, false)).toBe("ready");
    expect(topicState({ ...withText, job: job({ status: "queued" }) }, true)).toBe("reading");
    expect(topicState({ ...withText, job: job({ status: "done" }) }, true)).toBe("ready");
    expect(topicState({ ...withText, job: job({ status: "error" }) }, true)).toBe("error");
    // Parte nova depois da última leitura: a IA vai ler de novo.
    expect(topicState({ ...withText, job: job({ status: "done", created_at: "2026-12-07T09:00:00Z" }) }, true)).toBe("waiting_ai");
  });

  it("texto do projeto e da reunião inteira", () => {
    expect(topicText([part({ content: "só uma" })])).toBe("só uma");
    expect(topicText([part({ content: "a" }), part({ content: "b", file_name: "hp.mp4" })])).toBe("--- Parte 1 ---\na\n\n--- Parte 2 (hp.mp4) ---\nb");
    expect(meetingText([{ name: "HoraPoint", parts: [part({ content: "x" })] }, { name: "Vazio", parts: [] }])).toBe("== HoraPoint ==\nx");
    expect(meetingText([{ name: "Vazio", parts: [] }])).toBeNull();
  });

  it("sobe e desce na pauta", () => {
    expect(moveInAgenda(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveInAgenda(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveInAgenda(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveInAgenda(["a", "b"], "x", 1)).toEqual(["a", "b"]);
  });
});

describe("IA por projeto", () => {
  const projects = [
    { id: "hp", name: "HoraPoint" },
    { id: "hv", name: "ProjectHV" },
  ];
  const people = [{ id: "u1", name: "Ana Souza", email: "ana@x.com" }];
  const a: Activity = { titulo: "Ajustar login", descricao: "", projeto: "", responsavel: "Ana", tempo_minutos: 0, prioridade: "media", tipo: "", trecho: "", horario: "" };

  it("na pauta de um projeto, a atividade fica nele (ou no projeto citado, com observação)", () => {
    const topic = { project: projects[0] };
    expect(toDraft(a, { projects, people, topic })).toMatchObject({ project_id: "hp", assignee_id: "u1", ai_note: null });
    expect(toDraft({ ...a, projeto: "ProjectHV" }, { projects, people, topic })).toMatchObject({
      project_id: "hv",
      ai_note: "Falado na pauta do HoraPoint",
    });
    expect(toDraft({ ...a, projeto: "Inexistente" }, { projects, people, topic })).toMatchObject({ project_id: "hp", ai_note: null });
  });

  it("nos Assuntos gerais, projeto só se for dito", () => {
    expect(toDraft(a, { projects, people, topic: { project: null } }).project_id).toBeNull();
  });

  it("o pedido diz de que projeto é a conversa", () => {
    const ctx = { weekLabel: "07/12 a 11/12", notes: null, projects, people, existingTitles: [] };
    expect(blockPrompt({ ...ctx, topic: { project: projects[0] } }, "x", 0, 1)).toContain('pauta do projeto "HoraPoint"');
    expect(blockPrompt({ ...ctx, topic: { project: null } }, "x", 0, 1)).toContain("assuntos gerais");
    expect(blockPrompt(ctx, "x", 0, 1)).not.toContain("pauta");
  });

  it("junta as partes da transcrição do projeto", () => {
    expect(joinParts([{ content: "a" }])).toBe("a");
    expect(joinParts([{ content: "a", file_name: null }, { content: "b", file_name: "b.mp4" }])).toBe("--- Parte 1 ---\na\n\n--- Parte 2 (b.mp4) ---\nb");
  });
});

describe("Gemini", () => {
  it("vocabulário sem repetir nem nomes vazios, com limite", () => {
    expect(buildVocabulary(["HoraPoint", " horapoint ", "", null, "Ana  Souza", "A"])).toEqual(["HoraPoint", "Ana Souza"]);
    expect(buildVocabulary(["a1", "a2", "a3"], 2)).toEqual(["a1", "a2"]);
  });

  it("Gemini Transcribe: só o áudio com idioma e vocabulário (e sem nada na segunda tentativa)", () => {
    const body = geminiBody("gemini-3.5-transcribe", "QUJD", ["HoraPoint"]) as Record<string, unknown>;
    expect(body).toEqual({
      contents: [{ parts: [{ inline_data: { mime_type: "audio/ogg", data: "QUJD" } }] }],
      generationConfig: { audioTranscriptionConfig: { languageCodes: ["pt-BR"], customVocabulary: ["HoraPoint"] } },
    });
    expect(geminiBody("gemini-3.5-transcribe", "QUJD", ["HoraPoint"], true)).toEqual({
      contents: [{ parts: [{ inline_data: { mime_type: "audio/ogg", data: "QUJD" } }] }],
    });
  });

  it("outros Gemini: pedido em texto com os nomes e sem o raciocínio no 2.5 Flash", () => {
    const body = geminiBody("gemini-2.5-flash", "QUJD", ["HoraPoint"]) as {
      contents: { parts: { text?: string }[] }[];
      generationConfig: Record<string, unknown>;
    };
    expect(body.contents[0].parts[0].text).toContain("Nomes que podem aparecer: HoraPoint.");
    expect(body.generationConfig).toEqual({ temperature: 0, thinkingConfig: { thinkingBudget: 0 } });
  });

  it("lê o texto da resposta nos dois formatos", () => {
    expect(geminiText({ candidates: [{ content: { parts: [{ text: "oi " }, { text: "time" }] } }] })).toBe("oi time");
    expect(geminiText({ candidates: [{ content: { parts: [{ audioTranscription: { text: "bom dia" } }] } }] })).toBe("bom dia");
    expect(geminiText({ candidates: [{ content: { parts: [{ audio_transcription: { text: "ok" } }] } }] })).toBe("ok");
    expect(geminiText(null)).toBe("");
  });

  it("lista de modelos liberados", () => {
    expect(
      modelIds("google", {
        models: [
          { name: "models/gemini-3.5-transcribe", supportedGenerationMethods: ["generateContent"] },
          { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
          { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent", "countTokens"] },
        ],
      })
    ).toEqual(["gemini-2.5-flash", "gemini-3.5-transcribe"]);
    expect(modelIds("openai", { data: [{ id: "whisper-1" }, { id: "gpt-4.1" }] })).toEqual(["gpt-4.1", "whisper-1"]);
  });
});

describe("mensagens de erro da IA", () => {
  it("troca a resposta crua do fornecedor por uma frase curta", async () => {
    const { friendlyAiError } = await import("@/lib/ai-errors");
    expect(friendlyAiError('O Google respondeu 400: {"error":{"message":"API key not valid. Please pass a valid API key.","reason":"API_KEY_INVALID"}}')).toBe(
      "O Google recusou a chave. Confira se ela foi copiada inteira e salve de novo."
    );
    expect(friendlyAiError("A OpenAI recusou a chave (401). Confira a chave da IA.")).toContain("A OpenAI recusou a chave");
    expect(friendlyAiError('O Google respondeu 404: {"message":"This model models/gemini-2.5-flash is no longer available to new users."}')).toContain(
      "não liberou este modelo"
    );
    expect(friendlyAiError("Signal timed out.")).toContain("demorou demais");
    expect(friendlyAiError('O Google respondeu 400: {"x": 1}')).toBe("O Google respondeu 400. Confira o modelo e a chave na Configuração da IA.");
    expect(friendlyAiError("Informe o planning.")).toBe("Informe o planning.");
  });
});
