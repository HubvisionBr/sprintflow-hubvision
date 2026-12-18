/**
 * Skins da corrida: a roupa e as marcas de um personagem (cabelo, chapéu, máscara) desenhadas por
 * cima do boneco de cada pessoa. O rosto é sempre o da pessoa (`<nome>-cabeca.webp`); o cabelo dela
 * troca de cor pela máscara `<nome>-cabelo.webp`, mantendo o corte. O corpo é desenhado aqui, no
 * mesmo traço do boneco padrão, nos mesmos tamanhos do pódio e da pista.
 */

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
/** Caixa da cabeça original dentro do quadro com folga (para chapéus). */
export type HeadBox = { x: number; y: number; w: number; h: number };

export type Outfit = {
  /** Cor nova do cabelo da pessoa. */
  hair?: string;
  shirt: string;
  /** Aberta na frente (colete, camisa aberta): mostra o peito. */
  open?: boolean;
  /** Mangas compridas (terno): braço da cor da roupa, só a mão de pele. */
  long?: boolean;
  /** Sem mangas (colete, macacão): braço todo de pele. */
  sleeveless?: boolean;
  /** Estampa: listras, palmeiras ou zíper. */
  print?: { kind: "palms" | "zip" | "buttons" | "stripes"; color: string };
  pants: string;
  /** Bermuda: perna de pele do joelho para baixo. */
  shorts?: boolean;
  /** Barra felpuda da bermuda. */
  cuffs?: string;
  /** Faixa na cintura. */
  sash?: string;
  shoe: string;
  sole: string;
  /** Sandália: pé de pele com a tira. */
  sandals?: boolean;
  /** Atrás da cabeça (cabelo comprido, black power). */
  behind?: (g: Ctx, b: HeadBox) => void;
  /** Por cima da cabeça (chapéu, óculos, franja, nariz). */
  over?: (g: Ctx, b: HeadBox) => void;
  /** Detalhes do corpo de frente (espadas, bengala, gravata, corrente). */
  front?: (g: Ctx, P: (x: number, y: number) => Pt, s: number) => void;
  /** Detalhes do corpo correndo. */
  run?: (g: Ctx, bob: number) => void;
};

export type SkinDef = { id: string; outfit: Outfit };

const shade = (h: string, f: number) =>
  "#" +
  [1, 3, 5]
    .map((i) => Math.max(0, Math.min(255, Math.round(parseInt(h.substr(i, 2), 16) * f))).toString(16).padStart(2, "0"))
    .join("");

const OUTLINE = "#0e0c10";

function rect(g: Ctx, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}
function ellipse(g: Ctx, x: number, y: number, rx: number, ry: number, color: string, outline = true) {
  if (outline) {
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.ellipse(x, y, rx + 3, ry + 3, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}
function poly(g: Ctx, pts: Pt[], color: string, outline = true) {
  const path = () => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  };
  if (outline) {
    g.strokeStyle = OUTLINE;
    g.lineWidth = 6;
    g.lineJoin = "round";
    path();
    g.stroke();
  }
  g.fillStyle = color;
  path();
  g.fill();
}

/* ---------- As nove skins da primeira temporada (janeiro de 2027) ---------- */

const strawHat = (g: Ctx, b: HeadBox) => {
  const cx = b.x + b.w / 2;
  const brim = b.y + b.h * 0.26;
  ellipse(g, cx, brim, b.w * 0.66, b.h * 0.09, "#e8c25a");
  poly(g, [[cx - b.w * 0.36, brim], [cx - b.w * 0.33, b.y - b.h * 0.1], [cx + b.w * 0.33, b.y - b.h * 0.1], [cx + b.w * 0.36, brim]], "#f2d06b");
  rect(g, cx - b.w * 0.355, brim - b.h * 0.1, b.w * 0.71, b.h * 0.07, "#c8241c");
  // Trama da palha.
  for (let i = -3; i <= 3; i++) rect(g, cx + i * b.w * 0.09, b.y - b.h * 0.04, 2, b.h * 0.12, "#d9ad45");
  rect(g, cx - b.w * 0.6, brim, b.w * 1.2, 3, "#c79b3c");
};
const scar = (g: Ctx, b: HeadBox) => {
  const x = b.x + b.w * 0.33;
  const y = b.y + b.h * 0.66;
  g.strokeStyle = "#6b1d12";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x - 9, y);
  g.quadraticCurveTo(x, y + 6, x + 9, y);
  g.stroke();
  for (const dx of [-5, 0, 5]) rect(g, x + dx - 1, y - 2, 2, 6, "#6b1d12");
};

const swords = (g: Ctx, P: (x: number, y: number) => Pt, s: number) => {
  const handles = ["#f4f1ea", "#20202a", "#b52432"];
  handles.forEach((h, i) => {
    const [x0, y0] = P(16 + i * 2.5, 72);
    const [x1, y1] = P(24 + i * 3.5, 108);
    g.strokeStyle = OUTLINE;
    g.lineWidth = 3.6 * s;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = i === 0 ? "#e9e4d8" : "#2b2b36";
    g.lineWidth = 2.2 * s;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    const [hx, hy] = P(14.5 + i * 2.2, 66);
    g.strokeStyle = h;
    g.lineWidth = 2.4 * s;
    g.beginPath();
    g.moveTo(hx, hy);
    g.lineTo(x0, y0);
    g.stroke();
    rect(g, x0 - 2 * s, y0 - 1, 4 * s, 2 * s, "#d4a82c");
  });
};

export const SKINS: Record<string, SkinDef> = {
  "2027-01-luffy": {
    id: "2027-01-luffy",
    outfit: {
      hair: "#1d1b26",
      shirt: "#d22d26",
      open: true,
      sleeveless: true,
      print: { kind: "buttons", color: "#f2c94c" },
      pants: "#3f63b8",
      shorts: true,
      cuffs: "#f4f1ea",
      sash: "#f2c230",
      shoe: "#c99a4e",
      sole: "#8a6630",
      sandals: true,
      over: (g, b) => {
        scar(g, b);
        strawHat(g, b);
      },
      run: (g, bob) => {
        // Chapéu de palha nas costas.
        g.fillStyle = OUTLINE;
        g.beginPath();
        g.ellipse(23.5, 36 + bob, 6.2, 6.2, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#f2d06b";
        g.beginPath();
        g.ellipse(23.5, 36 + bob, 5.4, 5.4, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#c8241c";
        g.fillRect(19, 35 + bob, 9, 1.4);
      },
    },
  },
  "2027-01-zoro": {
    id: "2027-01-zoro",
    outfit: {
      hair: "#3f9a3c",
      shirt: "#f1eee4",
      pants: "#24382a",
      sash: "#4e8a3a",
      shoe: "#1c1b20",
      sole: "#3a3940",
      over: (g, b) => {
        for (const dy of [0.56, 0.62, 0.68]) ellipse(g, b.x + b.w * 0.06, b.y + b.h * dy, 3, 3, "#e3b23c", false);
      },
      front: swords,
      run: (g, bob) => {
        for (let i = 0; i < 3; i++) {
          g.strokeStyle = OUTLINE;
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(22 + i, 41 + bob);
          g.lineTo(12 + i, 50 + bob);
          g.stroke();
          g.strokeStyle = ["#e9e4d8", "#2b2b36", "#b52432"][i];
          g.lineWidth = 0.9;
          g.stroke();
        }
      },
    },
  },
  "2027-01-sanji": {
    id: "2027-01-sanji",
    outfit: {
      hair: "#f0cf52",
      shirt: "#1b1d27",
      long: true,
      print: { kind: "buttons", color: "#e3b23c" },
      pants: "#1b1d27",
      shoe: "#121218",
      sole: "#3a3940",
      over: (g, b) => {
        // Franja loira cobrindo um olho.
        poly(g, [[b.x + b.w * 0.5, b.y + b.h * 0.18], [b.x + b.w * 0.92, b.y + b.h * 0.2], [b.x + b.w * 0.86, b.y + b.h * 0.6], [b.x + b.w * 0.6, b.y + b.h * 0.5]], "#f0cf52");
        for (let i = 0; i < 4; i++) rect(g, b.x + b.w * (0.6 + i * 0.07), b.y + b.h * 0.25, 2, b.h * 0.25, "#c9a536");
      },
      front: (g, P, s) => {
        // Camisa azul-clara e gravata preta.
        const [x0, y0] = P(-3, 50);
        rect(g, x0, y0, 6 * s, 22 * s, "#9cc7e8");
        const [tx, ty] = P(-1.2, 51);
        rect(g, tx, ty, 2.4 * s, 20 * s, "#0c0c10");
      },
    },
  },
  "2027-01-franky": {
    id: "2027-01-franky",
    outfit: {
      hair: "#59c9e3",
      shirt: "#c8324a",
      open: true,
      print: { kind: "palms", color: "#e8e05a" },
      pants: "#20222c",
      shorts: true,
      shoe: "#c99a4e",
      sole: "#8a6630",
      sandals: true,
      over: (g, b) => {
        const cx = b.x + b.w / 2;
        // Topete azul jogado para a frente.
        poly(g, [[cx - b.w * 0.34, b.y + b.h * 0.16], [cx - b.w * 0.3, b.y - b.h * 0.12], [cx + b.w * 0.05, b.y - b.h * 0.3], [cx + b.w * 0.46, b.y - b.h * 0.22], [cx + b.w * 0.3, b.y - b.h * 0.04], [cx + b.w * 0.34, b.y + b.h * 0.16]], "#59c9e3");
        for (const k of [-0.15, 0.05, 0.22]) rect(g, cx + b.w * k, b.y - b.h * 0.16, 3, b.h * 0.22, "#3aa4bf");
        // Óculos escuros na testa.
        rect(g, cx - b.w * 0.34, b.y + b.h * 0.2, b.w * 0.68, b.h * 0.035, OUTLINE);
        ellipse(g, cx - b.w * 0.17, b.y + b.h * 0.24, b.w * 0.13, b.h * 0.055, "#2a3a55");
        ellipse(g, cx + b.w * 0.17, b.y + b.h * 0.24, b.w * 0.13, b.h * 0.055, "#2a3a55");
      },
      front: (g, P, s) => {
        // Corrente dourada.
        g.strokeStyle = "#e3b23c";
        g.lineWidth = 2.2 * s;
        g.beginPath();
        const [ax, ay] = P(-7, 51);
        const [mx, my] = P(0, 62);
        const [bx, by] = P(7, 51);
        g.moveTo(ax, ay);
        g.quadraticCurveTo(mx, my, bx, by);
        g.stroke();
      },
    },
  },
  "2027-01-robin": {
    id: "2027-01-robin",
    outfit: {
      hair: "#191826",
      shirt: "#4a2a63",
      sleeveless: true,
      print: { kind: "zip", color: "#d9d2e6" },
      pants: "#3c2252",
      shoe: "#2e1a3f",
      sole: "#55407a",
      behind: (g, b) => {
        // Cabelo preto liso até os ombros.
        poly(g, [[b.x + b.w * 0.04, b.y + b.h * 0.15], [b.x + b.w * 0.96, b.y + b.h * 0.15], [b.x + b.w * 1.02, b.y + b.h * 1.05], [b.x - b.w * 0.02, b.y + b.h * 1.05]], "#191826");
      },
      over: (g, b) => {
        // Franja reta.
        rect(g, b.x + b.w * 0.18, b.y + b.h * 0.12, b.w * 0.64, b.h * 0.12, "#191826");
        rect(g, b.x + b.w * 0.18, b.y + b.h * 0.24, b.w * 0.64, 3, OUTLINE);
      },
    },
  },
  "2027-01-brook": {
    id: "2027-01-brook",
    outfit: {
      hair: "#141218",
      shirt: "#15141b",
      long: true,
      pants: "#15141b",
      print: { kind: "stripes", color: "#2c2a36" },
      shoe: "#0c0c10",
      sole: "#3a3940",
      behind: (g, b) => ellipse(g, b.x + b.w / 2, b.y + b.h * 0.28, b.w * 0.72, b.h * 0.5, "#141218"),
      over: (g, b) => {
        const cx = b.x + b.w / 2;
        // Cartola.
        rect(g, cx - b.w * 0.5 - 3, b.y - b.h * 0.08 - 3, b.w + 6, b.h * 0.08 + 6, OUTLINE);
        rect(g, cx - b.w * 0.5, b.y - b.h * 0.08, b.w, b.h * 0.08, "#24222c");
        rect(g, cx - b.w * 0.3 - 3, b.y - b.h * 0.52 - 3, b.w * 0.6 + 6, b.h * 0.46 + 6, OUTLINE);
        rect(g, cx - b.w * 0.3, b.y - b.h * 0.52, b.w * 0.6, b.h * 0.46, "#24222c");
        rect(g, cx - b.w * 0.3, b.y - b.h * 0.18, b.w * 0.6, b.h * 0.07, "#6a4a9a");
      },
      front: (g, P, s) => {
        // Lenço azul no pescoço e bengala roxa.
        const [x, y] = P(0, 54);
        ellipse(g, x, y, 6 * s, 4.5 * s, "#3d63c9");
        ellipse(g, x, y, 1.6 * s, 1.6 * s, "#8d4fc9", false);
        const [cx0, cy0] = P(20, 70);
        const [cx1, cy1] = P(22, 116);
        g.strokeStyle = OUTLINE;
        g.lineWidth = 3.2 * s;
        g.beginPath();
        g.moveTo(cx0, cy0);
        g.lineTo(cx1, cy1);
        g.stroke();
        g.strokeStyle = "#8d4fc9";
        g.lineWidth = 1.8 * s;
        g.stroke();
      },
    },
  },
  "2027-01-nami": {
    id: "2027-01-nami",
    outfit: {
      hair: "#f0802a",
      shirt: "#2f6f9a",
      print: { kind: "stripes", color: "#e8c04a" },
      pants: "#7a4a2a",
      shorts: true,
      shoe: "#f0802a",
      sole: "#b55a1a",
      sandals: true,
      behind: (g, b) => {
        poly(g, [[b.x + b.w * 0.06, b.y + b.h * 0.2], [b.x + b.w * 0.94, b.y + b.h * 0.2], [b.x + b.w * 0.98, b.y + b.h * 0.8], [b.x + b.w * 0.02, b.y + b.h * 0.8]], "#f0802a");
      },
      front: (g, P, s) => {
        // Log Pose no pulso.
        const [x, y] = P(-16.5, 76);
        ellipse(g, x, y, 2.6 * s, 2.6 * s, "#7fd0e8");
      },
    },
  },
  "2027-01-chopper": {
    id: "2027-01-chopper",
    outfit: {
      shirt: "#c9876a",
      sleeveless: true,
      pants: "#7a2232",
      shorts: true,
      shoe: "#5a3a26",
      sole: "#3a2416",
      over: (g, b) => {
        const cx = b.x + b.w / 2;
        // Chifres.
        for (const d of [-1, 1]) {
          poly(g, [[cx + d * b.w * 0.38, b.y + b.h * 0.05], [cx + d * b.w * 0.62, b.y - b.h * 0.22], [cx + d * b.w * 0.68, b.y - b.h * 0.12], [cx + d * b.w * 0.46, b.y + b.h * 0.12]], "#8a5a32");
        }
        // Chapéu rosa com a cruz branca.
        ellipse(g, cx, b.y + b.h * 0.24, b.w * 0.6, b.h * 0.1, "#e48aa8");
        poly(g, [[cx - b.w * 0.42, b.y + b.h * 0.22], [cx - b.w * 0.38, b.y - b.h * 0.2], [cx + b.w * 0.38, b.y - b.h * 0.2], [cx + b.w * 0.42, b.y + b.h * 0.22]], "#ee9db8");
        rect(g, cx - b.w * 0.05, b.y - b.h * 0.14, b.w * 0.1, b.h * 0.3, "#ffffff");
        rect(g, cx - b.w * 0.15, b.y - b.h * 0.04, b.w * 0.3, b.h * 0.1, "#ffffff");
      },
      front: (g, P, s) => {
        // Alças da mochila azul.
        for (const d of [-1, 1]) {
          const [x0, y0] = P(d * 7, 50);
          rect(g, x0 - 1.5 * s, y0, 3 * s, 24 * s, "#2f5fb0");
        }
      },
      run: (g, bob) => {
        g.fillStyle = OUTLINE;
        g.fillRect(19.5, 33 + bob, 7, 10);
        g.fillStyle = "#2f5fb0";
        g.fillRect(20.2, 33.7 + bob, 5.6, 8.6);
      },
    },
  },
  "2027-01-usopp": {
    id: "2027-01-usopp",
    outfit: {
      hair: "#191826",
      shirt: "#7a5a36",
      sleeveless: true,
      pants: "#7a5a36",
      sash: "#e9e4d6",
      shoe: "#6a4a2a",
      sole: "#3a2416",
      over: (g, b) => {
        const cx = b.x + b.w / 2;
        // Bandana verde-oliva com os óculos de atirador.
        poly(g, [[cx - b.w * 0.44, b.y + b.h * 0.24], [cx - b.w * 0.36, b.y + b.h * 0.02], [cx + b.w * 0.36, b.y + b.h * 0.02], [cx + b.w * 0.44, b.y + b.h * 0.24]], "#7d7a3a");
        for (const d of [-1, 1]) {
          ellipse(g, cx + d * b.w * 0.16, b.y + b.h * 0.13, b.w * 0.1, b.w * 0.1, "#5a6a72");
          ellipse(g, cx + d * b.w * 0.16, b.y + b.h * 0.13, b.w * 0.05, b.w * 0.05, "#bfe3ef", false);
        }
        // Nariz comprido.
        const ny = b.y + b.h * 0.6;
        rect(g, cx - 2, ny - 7, b.w * 0.42 + 4, 14, OUTLINE);
        rect(g, cx, ny - 4, b.w * 0.42, 8, "#c98a5a");
        rect(g, cx, ny + 2, b.w * 0.42, 2, "#a86a3e");
      },
      front: (g, P, s) => {
        // Alças do macacão e munhequeira listrada.
        for (const d of [-1, 1]) {
          const [x0, y0] = P(d * 6, 50);
          rect(g, x0 - 1.5 * s, y0, 3 * s, 12 * s, "#5e4428");
        }
        const [wx, wy] = P(15, 74);
        rect(g, wx - 3 * s, wy, 6 * s, 4 * s, "#ffffff");
        rect(g, wx - 3 * s, wy + 1.3 * s, 6 * s, 1.4 * s, "#2f5fb0");
      },
    },
  },
};

/* ---------- Montagem: cabeça com o cabelo novo e os acessórios ---------- */

/** Folga em volta da cabeça para chapéus e cabelo grande (fração da altura da cabeça). */
const PAD_TOP = 0.6;
const PAD_SIDE = 0.4;
const PAD_BOTTOM = 0.1;

const make = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/** Cabelo da pessoa recolorido, mantendo a luz e a sombra do original. */
function recolor(head: CanvasImageSource & { width: number; height: number }, hair: CanvasImageSource | null, color: string) {
  const c = make(head.width, head.height);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(head, 0, 0);
  if (!hair) return c;
  const m = make(head.width, head.height);
  const mg = m.getContext("2d", { willReadFrequently: true })!;
  mg.drawImage(hair, 0, 0, head.width, head.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  const mask = mg.getImageData(0, 0, c.width, c.height).data;
  const [r, gg, b] = [1, 3, 5].map((i) => parseInt(color.substr(i, 2), 16));
  const p = img.data;
  for (let i = 0; i < p.length; i += 4) {
    if (mask[i + 3] < 128) continue;
    const l = (p[i] + p[i + 1] + p[i + 2]) / 3 / 110;
    const f = 0.45 + Math.min(1, l) * 0.85;
    p[i] = Math.min(255, r * f);
    p[i + 1] = Math.min(255, gg * f);
    p[i + 2] = Math.min(255, b * f);
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Cabeça vestida: o rosto da pessoa, o cabelo novo e o que vai atrás e por cima. */
export function dressHead(
  head: CanvasImageSource & { width: number; height: number },
  hair: CanvasImageSource | null,
  outfit: Outfit,
) {
  const h = head.height;
  const box: HeadBox = { x: h * PAD_SIDE, y: h * PAD_TOP, w: head.width, h };
  const c = make(head.width + 2 * h * PAD_SIDE, h * (1 + PAD_TOP + PAD_BOTTOM));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  outfit.behind?.(g, box);
  g.drawImage(outfit.hair ? recolor(head, hair, outfit.hair) : head, box.x, box.y);
  outfit.over?.(g, box);
  return { canvas: c, box };
}

/* ---------- Corpo de frente (pódio) e correndo (pista) ---------- */

/** Escala do desenho: 4 pixels por ponto, como as artes originais. */
const Z = 4;
const S = 1.45;
/** Espaço livre acima do boneco de frente e da corrida, para chapéus. */
const FRONT_PAD = 44 * Z;
export const RUN_PAD = 16 * Z;

function strokeLine(g: Ctx, a: Pt, b: Pt, r: number, color: string) {
  g.strokeStyle = color;
  g.lineCap = "round";
  g.lineWidth = 2 * r + 0.7;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0] + 0.001, b[1]);
  g.stroke();
}
type Seg = [Pt, Pt, number, string];
function limbs(g: Ctx, segs: Seg[], k = 1) {
  segs.forEach(([a, b, r]) => strokeLine(g, a, b, r * k + 0.75, OUTLINE));
  segs.forEach(([a, b, r, c]) => {
    strokeLine(g, a, b, r * k, shade(c, 0.82));
    const o = r * k * 0.28;
    strokeLine(g, [a[0] + o, a[1] - o], [b[0] + o, b[1] - o], r * k * 0.62, c);
  });
}

/**
 * Boneco parado de frente, no formato do `-frente.webp`. `pad` = pixels livres acima do topo da
 * cabeça (onde cabem os chapéus): fica fora da altura do boneco, como nas artes originais.
 */
export function drawFrontBody(skin: string, o: Outfit, head: { canvas: HTMLCanvasElement; box: HeadBox }, headUnits = 60) {
  const s = S;
  const top = FRONT_PAD / Z;
  const c = make(84 * s * Z, (120 * s + top) * Z);
  const g = c.getContext("2d")!;
  g.scale(Z, Z);
  g.translate(0, top);
  g.imageSmoothingQuality = "high";
  const cx = 42 * s;
  // Um pouco mais estreito que o boneco padrão, para ficar no porte das artes originais.
  const P = (x: number, y: number): Pt => [cx + x * s * 0.84, y * s];

  // Pés e pernas.
  [-1, 1].forEach((d) => {
    if (o.sandals) {
      limbs(g, [[P(d * 7, 112), P(d * 12, 113), 3.2, skin]], s);
      strokeLine(g, P(d * 6, 111), P(d * 12, 111), 0.7 * s, o.shoe);
      strokeLine(g, P(d * 5, 115.5), P(d * 14, 115.5), 0.9 * s, o.sole);
    } else {
      limbs(g, [[P(d * 7, 112), P(d * 12, 113), 3.6, o.shoe]], s);
      strokeLine(g, P(d * 5, 115.5), P(d * 14, 115.5), 0.9 * s, o.sole);
    }
  });
  [-1, 1].forEach((d) => {
    if (o.shorts) {
      limbs(g, [[P(d * 6, 92), P(d * 7, 107), 3.8, skin]], s);
      limbs(g, [[P(d * 5, 80), P(d * 6, 94), 5.4, o.pants]], s);
      if (o.cuffs) {
        // Barra felpuda: uma faixa curta em volta da bermuda.
        const [x, y] = P(d * 6, 93);
        rect(g, x - 6.6 * s, y - 0.4 * s, 13.2 * s, 4.4 * s, OUTLINE);
        rect(g, x - 5.9 * s, y + 0.3 * s, 11.8 * s, 3 * s, o.cuffs);
        rect(g, x - 5.9 * s, y + 2.4 * s, 11.8 * s, 0.9 * s, shade(o.cuffs, 0.8));
      }
    } else limbs(g, [[P(d * 5, 80), P(d * 7, 107), 5, o.pants]], s);
  });
  {
    const [x, y] = P(0, 86);
    rect(g, x, y, 1, (o.shorts ? 6 : 20) * s, shade(o.pants, 0.7));
  }

  // Braços (atrás do tronco nas laterais).
  [-1, 1].forEach((d) => {
    if (o.long) {
      limbs(g, [[P(d * 13, 56), P(d * 17, 78), 3.6, o.shirt]], s);
      limbs(g, [[P(d * 17, 78), P(d * 17.4, 81), 2.6, skin]], s);
    } else {
      limbs(g, [[P(d * 13, 56), P(d * 17, 80), 3.3, skin]], s);
      if (!o.sleeveless) limbs(g, [[P(d * 12, 55), P(d * 15, 66), 4.3, o.shirt]], s);
    }
  });

  // Tronco: aberto mostra o peito.
  if (o.open) {
    limbs(g, [[P(0, 55), P(0, 78), 7, skin]], s);
    limbs(g, [[P(-7, 56), P(-6, 78), 4.5, o.shirt], [P(7, 56), P(6, 78), 4.5, o.shirt]], s);
  } else limbs(g, [[P(-6, 56), P(-5, 77), 7, o.shirt], [P(6, 56), P(5, 77), 7, o.shirt], [P(0, 55), P(0, 78), 7, o.shirt]], s);

  const pr = o.print;
  if (pr?.kind === "buttons") [58, 64, 70].forEach((y) => [-3.6, 3.6].forEach((x) => rect(g, ...P(x, y), 1.4 * s, 1.4 * s, pr.color)));
  if (pr?.kind === "zip") {
    const [x, y] = P(-0.4, 51);
    rect(g, x, y, 0.9 * s, 27 * s, pr.color);
  }
  if (pr?.kind === "palms")
    [[-9, 60], [-6, 70], [8, 59], [9, 71], [-10, 75], [6, 66]].forEach(([x, y]) => {
      const [px, py] = P(x, y);
      rect(g, px - 1.2 * s, py, 2.4 * s, 0.9 * s, pr.color);
      rect(g, px - 0.3 * s, py, 0.7 * s, 2.2 * s, shade(pr.color, 0.7));
    });
  if (pr?.kind === "stripes") [56, 62, 68, 74].forEach((y) => rect(g, ...P(-10, y), 20 * s, 1.1 * s, pr.color));
  if (o.sash) limbs(g, [[P(-9, 79), P(9, 79), 2.6, o.sash]], s);

  // Pescoço e cabeça.
  limbs(g, [[P(0, 48), P(0, 50), 4, skin]], s);
  o.front?.(g, P, s);
  const k = headUnits / head.box.h;
  const hw = head.canvas.width * k;
  const hh = head.canvas.height * k;
  const neck = 48 * s + head.box.h * k * PAD_BOTTOM;
  g.drawImage(head.canvas, cx - hw / 2, neck - hh, hw, hh);
  return { canvas: c, pad: Math.round((top + 48 * s - headUnits) * Z) };
}

/** Oito quadros de corrida de 256 de largura, como o `-corrida.webp` (com RUN_PAD em cima). */
export function drawRunStrip(skin: string, o: Outfit, head: { canvas: HTMLCanvasElement; box: HeadBox }, headUnits = 27) {
  const N = 8;
  const top = RUN_PAD / Z;
  const strip = make(64 * Z * N, (70 + top) * Z);
  const sg = strip.getContext("2d")!;
  for (let k = 0; k < N; k++) {
    const cv = make(64 * Z, (70 + top) * Z);
    const q = cv.getContext("2d")!;
    q.scale(Z, Z);
    q.translate(0, 4 + top);
    q.imageSmoothingQuality = "high";
    const p = (k / N) * Math.PI * 2;
    const bob = -Math.abs(Math.cos(p)) * 2.4;
    const hip: Pt = [28, 45 + bob];
    const sh: Pt = [31, 33 + bob];
    const to = (from: Pt, a: number, l: number): Pt => [from[0] + Math.sin(a) * l, from[1] + Math.cos(a) * l];
    const leg = (ph: number, f: number) => {
      const a = 0.22 + 0.95 * Math.sin(ph);
      const kn = to(hip, a, 7.5);
      const b = a - 0.2 - 1.45 * Math.max(0, Math.cos(ph));
      const an = to(kn, b, 8);
      const ft = to(an, b + 1.45, 4.2);
      const shin = o.shorts ? skin : o.pants;
      limbs(q, [
        [an, ft, 1.9, shade(o.sandals ? skin : o.shoe, f)],
        [hip, kn, 3.1, shade(o.pants, f)],
        [kn, an, 2.5, shade(shin, f)],
      ]);
      if (o.cuffs) limbs(q, [[kn, to(kn, b, 0.6), 2.7, shade(o.cuffs, f)]]);
      strokeLine(q, to(an, b, 1.8), to(ft, b, 1.8), 0.3, shade(o.sole, f));
    };
    const arm = (ph: number, f: number) => {
      const a = -1.05 * Math.sin(ph) - 0.1;
      const el = to(sh, a, 6.5);
      const ha = to(el, a + 1.5, 6.5);
      const mid = to(sh, a, 4.8);
      const sleeve = o.long ? o.shirt : skin;
      const segs: Seg[] = [
        [sh, el, 1.9, shade(sleeve, f)],
        [el, ha, 1.7, shade(sleeve, f)],
      ];
      if (!o.sleeveless && !o.long) segs.push([sh, mid, 2.5, shade(o.shirt, Math.min(1, f * 1.12))]);
      limbs(q, segs);
      strokeLine(q, ha, ha, 1.9, shade(skin, f));
    };
    arm(p + Math.PI, 0.72);
    leg(p + Math.PI, 0.72);
    o.run?.(q, bob);
    limbs(q, [[[31, 33 + bob], [28.5, 43 + bob], 4.6, o.open ? skin : o.shirt]]);
    if (o.open) limbs(q, [[[29.6, 33 + bob], [27.2, 43 + bob], 2.6, o.shirt]]);
    if (o.sash) limbs(q, [[[25.2, 43.5 + bob], [31.4, 43.5 + bob], 1.3, o.sash]]);
    leg(p, 1);
    strokeLine(q, [32, 30 + bob], [33, 28 + bob], 2, skin);
    const k2 = headUnits / head.box.h;
    const hw = head.canvas.width * k2;
    const hh = head.canvas.height * k2;
    q.drawImage(head.canvas, 34 - hw / 2, 31 + bob + head.box.h * k2 * PAD_BOTTOM - hh, hw, hh);
    arm(p, 1);
    sg.drawImage(cv, k * 64 * Z, 0);
  }
  return strip;
}

