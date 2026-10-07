import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

/**
 * Liga/desliga os mascotes de projeto no app inteiro. Desligados por decisão do time;
 * o código fica aqui para reativar depois: basta trocar para `true`.
 */
export const MASCOTS_ENABLED = false;

/** A partir de quantos dias sem atividade o personagem deita para dormir. */
const SLEEP_AFTER_DAYS = 2;

type Mood = "acordado" | "dormindo" | "realizado";

function moodFor(status: string, lastTouchedAt: string | null): Mood {
  if (status === "completed") return "realizado";
  if (status === "suspended" || !lastTouchedAt) return "dormindo";
  const days = (Date.now() - new Date(lastTouchedAt).getTime()) / 86400000;
  return days >= SLEEP_AFTER_DAYS ? "dormindo" : "acordado";
}

const moodText: Record<Mood, string> = {
  acordado: "andando: o projeto foi mexido nos últimos 2 dias",
  dormindo: "dormindo: o projeto está há 2 dias ou mais sem atividade",
  realizado: "pulando de alegria: o projeto foi concluído",
};

/**
 * Personagens originais em pixel art 8-bit, 12×16, de corpo inteiro. Cada caractere é um pixel:
 * . vazio · b contorno · s pele/rosto · h cabelo ou chapéu · c roupa · k calça ou detalhe
 * m sapato · w branco · e olho
 */
const OUTLINE = "#1F2A37";

const BODY = [
  "..bbccccbb..",
  ".bsccccccsb.",
  ".bsccccccsb.",
  ".bbccccccbb.",
  "..bkkkkkkb..",
  "..bkkbbkkb..",
  "..bmmbbmmb..",
  "..bbb..bbb..",
];

const FACE = ["..bssssssb..", "..bsessesb..", "..bssssssb..", "...bssssb..."];

type Sprite = {
  name: string;
  colors: { s: string; h: string; c: string; k: string; m: string };
  rows: string[];
};

const sprites: Sprite[] = [
  {
    name: "aventureira",
    colors: { s: "#F6C9A0", h: "#B5442B", c: "#E8762B", k: "#2F4A7A", m: "#5A3A22" },
    rows: ["....bbbb....", "...bhhhhb...", "..bhhhhhhb..", "..bhhhhhhb..", ...FACE, ...BODY],
  },
  {
    name: "mago",
    colors: { s: "#F2D2B0", h: "#6B4BB8", c: "#6B4BB8", k: "#4B3390", m: "#2E2157" },
    rows: [
      ".....bb.....",
      "....bhhb....",
      "...bhhhhb...",
      ".bbhhhhhhbb.",
      ...FACE,
      "..bbccccbb..",
      ".bsccccccsb.",
      ".bsccccccsb.",
      ".bbccccccbb.",
      "..bccccccb..",
      ".bkcccccckb.",
      ".bkkkkkkkkb.",
      ".bbbbbbbbbb.",
    ],
  },
  {
    name: "robô",
    colors: { s: "#BFE3F2", h: "#9AA5B4", c: "#7C8896", k: "#59636F", m: "#3B434C" },
    rows: [
      ".....bb.....",
      "..bbbbbbbb..",
      "..bhhhhhhb..",
      "..bhhhhhhb..",
      "..bssssssb..",
      "..bsessesb..",
      "..bssssssb..",
      "..bbbbbbbb..",
      "..bbccccbb..",
      ".bhcwwwwchb.",
      ".bhcccccchb.",
      ".bbccccccbb.",
      "..bkkkkkkb..",
      "..bkkbbkkb..",
      "..bmmbbmmb..",
      "..bbb..bbb..",
    ],
  },
  {
    name: "astronauta",
    colors: { s: "#8FD3E8", h: "#F4F5F7", c: "#F4F5F7", k: "#D5DAE1", m: "#E8762B" },
    rows: [
      "...bbbbbb...",
      "..bhhhhhhb..",
      ".bhhhhhhhhb.",
      ".bhbbbbbbhb.",
      ".bhbssssbhb.",
      ".bhbsesebhb.",
      ".bhbbbbbbhb.",
      "..bhhhhhhb..",
      "..bbccccbb..",
      ".bhcckkcchb.",
      ".bhcckkcchb.",
      ".bbccccccbb.",
      "..bkkkkkkb..",
      "..bkkbbkkb..",
      "..bmmbbmmb..",
      "..bbb..bbb..",
    ],
  },
  {
    name: "ninja",
    colors: { s: "#F2D2B0", h: "#2E3A4A", c: "#2E3A4A", k: "#C9362C", m: "#1B232D" },
    rows: [
      "....bbbb....",
      "...bhhhhb...",
      "..bhhhhhhb..",
      "..bhhhhhhb..",
      "..bhhhhhhb..",
      "..bsessesb..",
      "..bhhhhhhb..",
      "...bhhhhb...",
      "..bbccccbb..",
      ".bhcccccchb.",
      ".bhcccccchb.",
      ".bbkkkkkkbb.",
      "..bccccccb..",
      "..bccbbccb..",
      "..bmmbbmmb..",
      "..bbb..bbb..",
    ],
  },
  {
    name: "exploradora",
    colors: { s: "#D9A679", h: "#3F8F5B", c: "#F1E4C3", k: "#7A5230", m: "#3B2A1A" },
    rows: ["....bbbb....", "...bhhhhb...", "..bhhhhhhb..", ".bbhhhhhhbb.", ...FACE, ...BODY],
  },
];

const W = 12;
const H = 16;

/**
 * Pose de comemoração dos personagens embutidos: tira os braços da lateral do tronco
 * e desenha os dois erguidos ao lado da cabeça. Cada item é [coluna, linha, pixel].
 */
const HANDS_UP: [number, number, string][] = [
  [1, 5, "b"], [10, 5, "b"],
  [0, 6, "b"], [1, 6, "s"], [10, 6, "s"], [11, 6, "b"],
  [0, 7, "b"], [1, 7, "s"], [10, 7, "s"], [11, 7, "b"],
  [0, 8, "b"], [1, 8, "c"], [10, 8, "c"], [11, 8, "b"],
  [1, 9, "."], [2, 9, "b"], [9, 9, "b"], [10, 9, "."],
  [1, 10, "."], [2, 10, "b"], [9, 10, "b"], [10, 10, "."],
  [1, 11, "."], [10, 11, "."],
];

const withHandsUp = (rows: string[]) => {
  const grid = rows.map((r) => [...r]);
  for (const [x, y, ch] of HANDS_UP) grid[y][x] = ch;
  return grid.map((r) => r.join(""));
};

// O mesmo projeto sempre recebe o mesmo personagem.
const hash = (seed: string) => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h;
};
const pick = (seed: string) => sprites[hash(seed) % sprites.length];

/** Personagens desenhados no código: usados quando não há folha de sprites em public/sprites. */
function BuiltInMascot({
  seed,
  slot,
  status,
  lastTouchedAt,
  className,
}: {
  /** Id do projeto: define qual personagem ele ganha. */
  seed: string;
  slot?: number;
  status: string;
  lastTouchedAt: string | null;
  className?: string;
}) {
  const mood = moodFor(status, lastTouchedAt);
  const sprite = slot === undefined ? pick(seed) : sprites[slot % sprites.length];
  const lying = mood === "dormindo";
  const label = `Personagem do projeto (${sprite.name}), ${moodText[mood]}`;

  const fill: Record<string, string> = { b: OUTLINE, w: "#FFFFFF", ...sprite.colors };

  // Deitado: gira 90° no sentido horário (cabeça para a direita, pés para a esquerda)
  // e desce 3 linhas para sobrar espaço para o "z z" em cima.
  const Z_ROOM = 3;
  const place = (x: number, y: number) => (lying ? { x: H - 1 - y, y: x + Z_ROOM } : { x, y });
  const cols = lying ? H : W;
  const rows = lying ? W + Z_ROOM : H;

  const pixels: JSX.Element[] = [];
  const eyes: JSX.Element[] = [];
  const spriteRows = mood === "realizado" ? withHandsUp(sprite.rows) : sprite.rows;
  spriteRows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      const p = place(x, y);
      const key = `${x}-${y}`;
      if (ch === "e") {
        // por baixo do olho fica a cor do rosto, que aparece quando ele pisca
        pixels.push(<rect key={key} x={p.x} y={p.y} width="1" height="1" fill={fill.s} />);
        eyes.push(
          lying ? (
            // olho fechado: um risco fino
            <rect key={key} x={p.x + 0.3} y={p.y} width="0.4" height="1" fill={OUTLINE} />
          ) : (
            <rect key={key} x={p.x} y={p.y} width="1" height="1" fill={OUTLINE} />
          )
        );
        return;
      }
      pixels.push(<rect key={key} x={p.x} y={p.y} width="1" height="1" fill={fill[ch]} />);
    });
  });

  const PX = 3; // tamanho de cada pixel do sprite, em px de tela

  return (
    <span role="img" aria-label={label} title={label} className={cn("inline-flex shrink-0", className)}>
      <svg
        className={mood === "realizado" ? "mascot-jump" : undefined}
        viewBox={`0 0 ${cols} ${rows}`}
        width={cols * PX}
        height={rows * PX}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {pixels}
        <g className={lying ? undefined : "mascot-blink"}>{eyes}</g>
        {lying && (
          <g fill={OUTLINE}>
            <g className="mascot-z">
              <rect x="11" y="0.6" width="2" height="0.5" />
              <rect x="12" y="1.1" width="0.5" height="0.5" />
              <rect x="11.5" y="1.6" width="0.5" height="0.5" />
              <rect x="11" y="2.1" width="2" height="0.5" />
            </g>
            <g className="mascot-z mascot-z-late">
              <rect x="13.8" y="0" width="1.5" height="0.4" />
              <rect x="14.5" y="0.4" width="0.4" height="0.4" />
              <rect x="14.2" y="0.8" width="0.4" height="0.4" />
              <rect x="13.8" y="1.2" width="1.5" height="0.4" />
            </g>
          </g>
        )}
      </svg>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Folha de sprites vinda de arquivo                                   */
/* ------------------------------------------------------------------ */

type Cell = [number, number];

/**
 * Formato de public/sprites/mascots.json (ver public/sprites/README.md).
 * A imagem é uma grade de quadros do mesmo tamanho; cada personagem aponta
 * para o quadro "de pé" e, se existirem, para os quadros da animação parada
 * e para o quadro "dormindo".
 */
type SheetConfig = {
  image: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  /** Quantos px de tela vale cada pixel do sprite (padrão 2). */
  scale?: number;
  /** Quadros por segundo da animação parada (padrão 3). */
  fps?: number;
  characters: {
    name?: string;
    stand: Cell;
    frames?: Cell[];
    /** Quadros de comemoração (ex.: braços para cima), usados quando o projeto está concluído. */
    jump?: Cell[];
    sleep?: Cell;
    /** Ajuste manual, em px da imagem: quanto descer (positivo) ou subir o boneco de pé. */
    offsetY?: number;
  }[];
};

/**
 * Folga transparente de cada personagem, medida na própria imagem (em px da imagem):
 * embaixo dele quando está de pé (uma só para a animação inteira, para os passos não
 * mudarem de altura) e na lateral que vira "chão" quando o quadro de pé é deitado.
 */
type Gaps = { bottom: number; lying: number };
type LoadedSheet = SheetConfig & { gaps: Gaps[] };

const isCell = (v: unknown): v is Cell =>
  Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 0);

function parseSheet(raw: unknown): SheetConfig | null {
  const c = raw as Partial<SheetConfig> | null;
  if (!c || typeof c.image !== "string") return null;
  const nums = [c.frameWidth, c.frameHeight, c.columns, c.rows];
  if (!nums.every((n) => typeof n === "number" && n > 0)) return null;
  if (!Array.isArray(c.characters)) return null;
  const characters = c.characters.filter(
    (ch) =>
      ch &&
      isCell(ch.stand) &&
      (ch.sleep === undefined || isCell(ch.sleep)) &&
      (ch.frames === undefined || (Array.isArray(ch.frames) && ch.frames.every(isCell))) &&
      (ch.jump === undefined || (Array.isArray(ch.jump) && ch.jump.every(isCell)))
  );
  if (characters.length === 0) return null;
  // só nomes de arquivo simples, dentro de public/sprites
  if (!/^[\w.-]+\.(png|gif|webp)$/i.test(c.image)) return null;
  return { ...(c as SheetConfig), characters };
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/**
 * Mede quanto espaço vazio sobra embaixo e à direita de cada personagem dentro
 * do quadro. Sem isso, um boneco menor que o quadro parece flutuar acima do cartão.
 *
 * Uma linha (ou coluna) só conta como "corpo" quando tem pixels suficientes: assim o
 * boneco se apoia nos pés ou nas costas, e não na ponta de um detalhe solto.
 */
async function measureGaps(sheet: SheetConfig): Promise<Gaps[]> {
  const none = sheet.characters.map(() => ({ bottom: 0, lying: 0 }));
  try {
    const img = await loadImage(`/sprites/${sheet.image}`);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return none;
    ctx.drawImage(img, 0, 0);
    const { frameWidth: fw, frameHeight: fh } = sheet;

    const measure = ([col, row]: Cell) => {
      const { data } = ctx.getImageData(col * fw, row * fh, fw, fh);
      const solid = (x: number, y: number) => data[(y * fw + x) * 4 + 3] > 16;

      // de baixo para cima, até a primeira linha com algum pixel
      let bottom = 0;
      for (let y = fh - 1; y >= 0; y--, bottom++) {
        let any = false;
        for (let x = 0; x < fw && !any; x++) any = solid(x, y);
        if (any) break;
      }

      // da direita para a esquerda, até a primeira coluna com pelo menos 25% da altura preenchida
      const minCol = Math.max(1, Math.round(fh * 0.25));
      let right = 0;
      for (let x = fw - 1; x >= 0; x--, right++) {
        let n = 0;
        for (let y = 0; y < fh; y++) if (solid(x, y)) n++;
        if (n >= minCol) break;
      }

      // quadro vazio (ou quase): não desloca nada
      return { bottom: bottom >= fh ? 0 : bottom, right: right >= fw ? 0 : right };
    };

    return sheet.characters.map((ch) => {
      const cells = [ch.stand, ...(ch.frames ?? []), ...(ch.jump ?? [])];
      return {
        // a menor folga entre os quadros: o ponto mais baixo da animação toca a borda
        bottom: Math.min(...cells.map((cell) => measure(cell).bottom)),
        lying: measure(ch.stand).right,
      };
    });
  } catch {
    return none;
  }
}

/**
 * Lê public/sprites/mascots.json. O arquivo pode descrever uma folha só (formato
 * antigo) ou várias, em `{ "sheets": [ ... ] }`; os personagens de todas entram
 * na mesma lista, na ordem em que aparecem.
 */
function useMascotSheets() {
  return useQuery({
    queryKey: ["mascot-sheet"],
    // com os mascotes desligados, nem busca a folha de sprites
    enabled: MASCOTS_ENABLED,
    staleTime: Infinity,
    retry: false,
    // arquivo opcional: a consulta nunca falha; sem arquivo ela devolve [] e o app
    // usa só os personagens embutidos, sem aviso de erro
    queryFn: async (): Promise<LoadedSheet[]> => {
      try {
        const res = await fetch("/sprites/mascots.json", { cache: "no-cache" });
        if (!res.ok) return [];
        const raw = await res.json();
        const list: unknown[] = Array.isArray(raw?.sheets) ? raw.sheets : [raw];
        const sheets = list.map(parseSheet).filter((x): x is SheetConfig => x !== null);
        return Promise.all(sheets.map(async (sheet) => ({ ...sheet, gaps: await measureGaps(sheet) })));
      } catch {
        return [];
      }
    },
  });
}

/** Avança os quadros da animação parada; fica no primeiro se o sistema pede menos movimento. */
function useFrameIndex(count: number, fps: number, active: boolean) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!active || count < 2) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % count), 1000 / fps);
    return () => window.clearInterval(id);
  }, [count, fps, active]);
  return active && count > 1 ? i % count : 0;
}

function SheetMascot({
  sheet,
  index,
  lying,
  jumping,
  still,
  label,
  className,
}: {
  sheet: LoadedSheet;
  /** Qual personagem da folha usar. */
  index: number;
  lying: boolean;
  /** Projeto concluído: dá pulinhos em vez de andar, com os quadros de comemoração se houver. */
  jumping: boolean;
  /** Parado no quadro de frente, sem animação (usado na lista de escolha). */
  still?: boolean;
  label: string;
  className?: string;
}) {
  const i = index % sheet.characters.length;
  const character = sheet.characters[i];
  const gaps = sheet.gaps[i] ?? { bottom: 0, lying: 0 };
  const scale = sheet.scale && sheet.scale > 0 ? sheet.scale : 2;
  const fps = sheet.fps && sheet.fps > 0 ? sheet.fps : 3;
  const w = sheet.frameWidth * scale;
  const h = sheet.frameHeight * scale;

  // Com quadro de "dormindo" na folha, usa ele; sem, deita o quadro de pé girando 90°.
  const useSleepFrame = lying && !!character.sleep;
  const rotate = lying && !character.sleep;

  // De pé alterna os quadros de andar; concluído alterna os de comemoração, se a folha
  // tiver (senão fica no quadro parado, só com o pulinho).
  const walk = character.frames && character.frames.length > 0 ? character.frames : [character.stand];
  const cheer = character.jump && character.jump.length > 0 ? character.jump : [character.stand];
  const cycle = jumping ? cheer : walk;
  const frame = useFrameIndex(cycle.length, fps, !lying && !still);
  const [col, row] = useSleepFrame ? character.sleep! : lying ? character.stand : cycle[frame] ?? character.stand;
  const name = character.name ? `${character.name}, ` : "";

  // Desce o boneco o tanto que sobra de vazio embaixo dele, para ele encostar na borda
  // do cartão. `offsetY` é o ajuste fino por personagem: serve quando o ponto mais baixo
  // do desenho não são os pés (mãos, cauda, capa) e o boneco precisa afundar um pouco mais.
  const gap = rotate ? gaps.lying : useSleepFrame ? 0 : gaps.bottom + (character.offsetY ?? 0);
  const drop = gap * scale;

  return (
    <span
      role="img"
      aria-label={`Personagem do projeto (${name}${label})`}
      title={`Personagem do projeto (${name}${label})`}
      className={cn("relative inline-flex shrink-0", className)}
      // girado, a caixa troca largura por altura para continuar apoiada na borda do cartão
      style={{ width: rotate ? h : w, height: rotate ? w : h }}
    >
      <span
        aria-hidden="true"
        className={jumping ? "mascot-jump" : undefined}
        style={{
          position: "absolute",
          left: rotate ? (h - w) / 2 : 0,
          top: (rotate ? (w - h) / 2 : 0) + drop,
          width: w,
          height: h,
          backgroundImage: `url(/sprites/${sheet.image})`,
          backgroundRepeat: "no-repeat",
          backgroundPosition: `-${col * w}px -${row * h}px`,
          backgroundSize: `${sheet.columns * w}px ${sheet.rows * h}px`,
          imageRendering: "pixelated",
          transform: rotate ? "rotate(90deg)" : undefined,
        }}
      />
      {lying && (
        <span
          aria-hidden="true"
          className="mascot-z absolute right-0 text-xs font-bold leading-none text-foreground"
          style={{ top: drop - 14 }}
        >
          z z
        </span>
      )}
    </span>
  );
}

/**
 * Personagem do projeto, parado na borda de cima do cartão. Anda no lugar enquanto o
 * projeto tem atividade, deita depois de 2 dias parado e pula quando está concluído.
 *
 * Os personagens vêm das folhas de sprites em public/sprites; sem nenhuma folha, usa
 * os desenhados no código. `slot` é a posição do personagem na lista.
 */
export function ProjectMascot(props: {
  /** Id do projeto: usado para escolher o personagem quando não há `slot`. */
  seed: string;
  /** Posição do personagem na lista. */
  slot?: number;
  /** Parado, sem animação (usado na lista de escolha). */
  still?: boolean;
  status: string;
  lastTouchedAt: string | null;
  className?: string;
}) {
  const { data: sheets = [], isLoading } = useMascotSheets();
  if (isLoading) return null;

  const fromSheets = sheets.reduce((n, sh) => n + sh.characters.length, 0);
  // Com folha de arquivo, só os personagens dela entram; os desenhados no código
  // ficam de reserva para quando não há nenhuma folha.
  if (fromSheets === 0) return <BuiltInMascot {...props} />;
  const index = (props.slot ?? hash(props.seed)) % fromSheets;

  // acha em qual folha esse índice cai
  let local = index;
  let sheet = sheets[0];
  for (const sh of sheets) {
    if (local < sh.characters.length) {
      sheet = sh;
      break;
    }
    local -= sh.characters.length;
  }

  const mood = moodFor(props.status, props.lastTouchedAt);
  return (
    <SheetMascot
      sheet={sheet}
      index={local}
      lying={mood === "dormindo"}
      jumping={mood === "realizado" && !props.still}
      still={props.still}
      label={moodText[mood]}
      className={props.className}
    />
  );
}

/** Quantos personagens existem para escolher: os das folhas de arquivo ou, sem folha, os embutidos. */
export function useMascotCount() {
  const { data: sheets = [], isLoading } = useMascotSheets();
  if (isLoading) return 0;
  const fromSheets = sheets.reduce((n, sh) => n + sh.characters.length, 0);
  return fromSheets > 0 ? fromSheets : sprites.length;
}

/** Um personagem específico, parado: usado na lista de escolha do mascote do projeto. */
export function MascotOption({ index }: { index: number }) {
  return (
    <ProjectMascot
      seed={String(index)}
      slot={index}
      status="active"
      lastTouchedAt={new Date().toISOString()}
      still
    />
  );
}
