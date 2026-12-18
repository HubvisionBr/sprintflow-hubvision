/**
 * Skins da corrida: a roupa e as marcas de um personagem (cabelo, chapéu, máscara) desenhadas por
 * cima do boneco de cada pessoa. O rosto é sempre o da pessoa (`<nome>-cabeca.webp`); o cabelo dela
 * troca de cor pela máscara `<nome>-cabelo.webp`, mantendo o corte. O corpo é desenhado aqui, no
 * mesmo traço do boneco padrão, nos mesmos tamanhos do pódio e da pista.
 */

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
/** Caixa da cabeça original dentro do quadro com folga (para chapéus). */
export type HeadBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Topo do cabelo da pessoa e a linha da testa (onde a franja e o chapéu assentam). */
  top: number;
  line: number;
};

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
  behind?: (g: Ctx, b: HeadBox, skin?: string) => void;
  /** Por cima da cabeça (chapéu, óculos, franja, nariz). */
  over?: (g: Ctx, b: HeadBox, skin?: string) => void;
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

/* ---------- Traço: formas lisas com contorno, sombra e brilho ---------- */

/** Caminho fechado e arredondado passando perto dos pontos (curva pelos meios). */
function smoothPath(g: Ctx, pts: Pt[]) {
  const n = pts.length;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  g.beginPath();
  const start = mid(pts[n - 1], pts[0]);
  g.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    g.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  g.closePath();
}

type Fill = {
  /** Sombra: a mesma forma deslocada, pintada por dentro (dx, dy em fração do tamanho). */
  shadow?: [number, number];
  /** Brilho: idem, mais claro. */
  light?: [number, number];
  /** Grossura do contorno. */
  line?: number;
  /** Cantos vivos em vez de curvas. */
  sharp?: boolean;
};

/** Forma pintada no estilo das artes: contorno escuro, cor, sombra embaixo e um brilho em cima. */
function shape(g: Ctx, pts: Pt[], color: string, f: Fill = {}) {
  const path = (dx = 0, dy = 0) => {
    const moved = pts.map(([x, y]) => [x + dx, y + dy] as Pt);
    if (f.sharp) {
      g.beginPath();
      moved.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
    } else smoothPath(g, moved);
  };
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  g.save();
  g.lineJoin = "round";
  g.strokeStyle = OUTLINE;
  g.lineWidth = f.line ?? 6;
  path();
  g.stroke();
  g.fillStyle = color;
  g.fill();
  g.clip();
  const [sx, sy] = f.shadow ?? [0.16, 0.2];
  g.fillStyle = shade(color, 0.74);
  g.beginPath();
  g.rect(-1e4, -1e4, 2e4, 2e4);
  path(-sx * w, -sy * h);
  g.fill("evenodd");
  if (f.light) {
    g.fillStyle = shade(color, 1.28);
    g.beginPath();
    g.rect(-1e4, -1e4, 2e4, 2e4);
    path(f.light[0] * w, f.light[1] * h);
    g.fill("evenodd");
  }
  g.restore();
}

/** Traço grosso com contorno (fio, alça, bengala, chifre). */
function stroke(g: Ctx, pts: Pt[], width: number, color: string, line = 2) {
  const draw = () => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  };
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = OUTLINE;
  g.lineWidth = width + 2 * line;
  draw();
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = width;
  draw();
  g.stroke();
  g.restore();
}

/** Fios de cabelo: curvas finas mais escuras por dentro de um penteado. */
function strands(g: Ctx, lines: Pt[][], color: string, width: number) {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  for (const l of lines) {
    g.beginPath();
    g.moveTo(l[0][0], l[0][1]);
    if (l.length === 3) g.quadraticCurveTo(l[1][0], l[1][1], l[2][0], l[2][1]);
    else l.slice(1).forEach(([x, y]) => g.lineTo(x, y));
    g.stroke();
  }
  g.restore();
}

/** Pontos de uma forma escritos em fração da cabeça (0 a 1, podendo passar). */
const at = (b: HeadBox) => (fx: number, fy: number): Pt => [b.x + fx * b.w, b.y + fy * b.h];

/* ---------- As nove skins da primeira temporada (janeiro de 2027) ---------- */

/** Linha do cabelo (onde começa a testa) e topo, em fração da cabeça. */
const lineOf = (b: HeadBox) => (b.line - b.y) / b.h;
const topOf = (b: HeadBox) => (b.top - b.y) / b.h;

const strawHat = (g: Ctx, b: HeadBox) => {
  const p = at(b);
  const brim = lineOf(b) + 0.02;
  const top = topOf(b) - 0.04;
  // Aba larga, mais clara em cima e com a sombra embaixo.
  shape(g, [p(-0.24, brim), p(0.1, brim - 0.08), p(0.9, brim - 0.08), p(1.24, brim), p(0.9, brim + 0.09), p(0.1, brim + 0.09)], "#f2cf6a", {
    shadow: [0, -0.35],
  });
  // Copa arredondada com a fita vermelha.
  const crown: Pt[] = [p(0.12, brim - 0.02), p(0.1, top + 0.1), p(0.3, top), p(0.7, top), p(0.9, top + 0.1), p(0.88, brim - 0.02)];
  shape(g, crown, "#f6d87a", { shadow: [0.18, 0], light: [-0.12, 0.1] });
  shape(g, [p(0.12, brim - 0.13), p(0.88, brim - 0.13), p(0.88, brim - 0.03), p(0.12, brim - 0.03)], "#d0261d", { sharp: true, line: 5 });
  // Trama da palha.
  strands(
    g,
    [0.24, 0.38, 0.52, 0.66, 0.78].map((x) => [p(x, top + 0.05), p(x + 0.02, brim - 0.15)]),
    "#d4a84a",
    3,
  );
};

const scar = (g: Ctx, b: HeadBox) => {
  const p = at(b);
  strands(g, [[p(0.24, 0.66), p(0.32, 0.7), p(0.4, 0.66)]], "#7a2416", 4);
  strands(g, [0.27, 0.32, 0.37].map((x) => [p(x, 0.64), p(x, 0.71)]), "#7a2416", 3);
};

const swords = (g: Ctx, P: (x: number, y: number) => Pt, s: number) => {
  // Três espadas presas na faixa, do lado direito.
  ["#f4f1ea", "#2b2b36", "#b52432"].forEach((handle, i) => {
    const top = P(15 + i * 2.6, 70);
    const tip = P(21 + i * 3.4, 110);
    stroke(g, [top, tip], 1.9 * s, i === 0 ? "#ece7da" : "#2f2f3a", 0.6);
    stroke(g, [P(13.4 + i * 2.4, 62), top], 1.6 * s, handle, 0.6);
    const [gx, gy] = top;
    g.fillStyle = "#d4a82c";
    g.fillRect(gx - 1.6 * s, gy - 0.6 * s, 3.2 * s, 1.4 * s);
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
        stroke(g, [[22.5, 31 + bob], [24.5, 40 + bob]], 0.5, "#c8241c", 0.3);
        g.fillStyle = OUTLINE;
        g.beginPath();
        g.ellipse(23.5, 37 + bob, 6.4, 6.4, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#f2d06b";
        g.beginPath();
        g.ellipse(23.5, 37 + bob, 5.6, 5.6, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#d4a84a";
        g.beginPath();
        g.ellipse(23.5, 37 + bob, 3.2, 3.2, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#c8241c";
        g.fillRect(20.3, 36.4 + bob, 6.4, 1.2);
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
        // Três brincos de ouro na orelha esquerda.
        const p = at(b);
        [0.66, 0.73, 0.8].forEach((y, i) => {
          stroke(g, [p(0.04, y - 0.02), p(0.04, y + 0.02)], 2, "#e3b23c", 1.5);
          g.fillStyle = OUTLINE;
          g.beginPath();
          g.ellipse(...p(0.04, y + 0.035), 4.5 - i * 0.4, 5.5 - i * 0.4, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "#f0c24a";
          g.beginPath();
          g.ellipse(...p(0.04, y + 0.035), 3 - i * 0.4, 4 - i * 0.4, 0, 0, Math.PI * 2);
          g.fill();
        });
      },
      front: (g, P, s) => {
        // Bandana preta amarrada no braço esquerdo.
        stroke(g, [P(-14.5, 60), P(-18.5, 61)], 2.6 * s, "#1c1b22", 0.6);
        swords(g, P, s);
      },
      run: (g, bob) => {
        ["#e9e4d8", "#2b2b36", "#b52432"].forEach((c, i) => stroke(g, [[22 + i, 41 + bob], [12 + i, 51 + bob]], 0.9, c, 0.45));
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
        // Franja loira que desce em curva e cobre o olho direito.
        const p = at(b);
        const line = lineOf(b);
        const top = topOf(b);
        shape(
          g,
          [p(0.34, top + 0.02), p(0.7, top - 0.02), p(0.98, top + 0.1), p(1.04, line + 0.12), p(0.96, 0.66), p(0.84, 0.7), p(0.72, 0.55), p(0.56, line + 0.06), p(0.4, line - 0.02)],
          "#f2d35c",
          { shadow: [0.12, 0.14], light: [-0.1, 0.12] },
        );
        strands(
          g,
          [
            [p(0.46, top + 0.08), p(0.78, line - 0.02), p(0.86, 0.62)],
            [p(0.6, top + 0.06), p(0.9, line), p(0.94, 0.56)],
            [p(0.42, line - 0.06), p(0.66, line + 0.04), p(0.76, 0.56)],
          ],
          "#c9a536",
          3,
        );
      },
      front: (g, P, s) => {
        // Camisa azul-clara e gravata preta no paletó.
        shape(g, [P(-4, 50), P(4, 50), P(2.6, 70), P(-2.6, 70)], "#a9cfee", { sharp: true, line: 0.8 });
        shape(g, [P(-1.2, 51), P(1.2, 51), P(1.8, 66), P(0, 69), P(-1.8, 66)], "#0c0c10", { sharp: true, line: 0.5 });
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
        const p = at(b);
        const line = lineOf(b);
        const top = topOf(b);
        // Topete azul grande, jogado para a frente.
        shape(
          g,
          [p(0.06, line + 0.04), p(0.04, top + 0.06), p(0.2, top - 0.12), p(0.5, top - 0.24), p(0.84, top - 0.24), p(1.08, top - 0.14), p(0.98, top - 0.04), p(0.96, line + 0.04), p(0.5, line - 0.02)],
          "#5fd0ea",
          { shadow: [0.1, 0.18], light: [-0.08, 0.14] },
        );
        strands(
          g,
          [
            [p(0.16, top + 0.02), p(0.4, top - 0.18), p(0.84, top - 0.2)],
            [p(0.3, line - 0.04), p(0.5, top - 0.1), p(0.98, top - 0.1)],
            [p(0.56, line - 0.04), p(0.72, top), p(1.02, top - 0.06)],
          ],
          "#3aa4bf",
          4,
        );
        // Óculos escuros na testa.
        const y = line + 0.05;
        strands(g, [[p(0.06, y), p(0.94, y)]], OUTLINE, 6);
        for (const x of [0.3, 0.7]) shape(g, [p(x - 0.16, y - 0.04), p(x + 0.16, y - 0.04), p(x + 0.14, y + 0.07), p(x - 0.14, y + 0.07)], "#2a3f66", { light: [-0.2, -0.3] });
      },
      front: (g, P, s) => {
        // Corrente dourada no peito.
        stroke(g, [P(-6, 51), P(-3, 58), P(0, 60), P(3, 58), P(6, 51)], 1.1 * s, "#e3b23c", 0.5);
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
        // Cabelo preto liso e comprido: desce dos lados da cabeça até os ombros.
        const p = at(b);
        const top = topOf(b) + 0.12;
        shape(g, [p(0.5, top), p(0.96, top + 0.04), p(1.08, 0.36), p(1.12, 0.8), p(1.08, 1.1), p(0.94, 1.16), p(0.82, 1.0), p(0.18, 1.0), p(0.06, 1.16), p(-0.08, 1.1), p(-0.12, 0.8), p(-0.08, 0.36), p(0.04, top + 0.04)], "#2b2540", {
          shadow: [0.08, 0],
          light: [-0.04, 0.03],
        });
      },
      front: (g, P, s) => {
        // Pontas do cabelo caindo nos ombros.
        for (const d of [-1, 1]) shape(g, [P(d * 9, 47), P(d * 15, 48), P(d * 15.5, 56), P(d * 11, 55)], "#2b2540", { line: 0.8, shadow: [0.1 * d, 0.2] });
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
      behind: (g, b) => {
        // Black power redondo e fofo, um pouco maior que a cabeça.
        const p = at(b);
        const [cx, cy] = p(0.5, topOf(b) + 0.26);
        const r = b.w * 0.62;
        const pts: Pt[] = [];
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * Math.PI * 2;
          const k = i % 2 ? 0.93 : 1.02;
          pts.push([cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k * 0.9]);
        }
        shape(g, pts, "#1d1a24", { shadow: [0.06, 0.1], light: [-0.05, 0.06] });
      },
      over: (g, b) => {
        // Cartola pequena, de lado, apoiada no black power.
        const p = at(b);
        const base = topOf(b) + 0.26 - (b.w * 0.62 * 0.9) / b.h + 0.08;
        g.save();
        const [rx, ry] = p(0.6, base);
        g.translate(rx, ry);
        g.rotate(0.16);
        g.translate(-rx, -ry);
        shape(g, [p(0.32, base - 0.4), p(0.86, base - 0.4), p(0.84, base), p(0.34, base)], "#2a2833", { sharp: true, shadow: [0.18, 0], light: [-0.12, 0] });
        shape(g, [p(0.34, base - 0.1), p(0.84, base - 0.1), p(0.84, base - 0.02), p(0.34, base - 0.02)], "#7a4fb0", { sharp: true, line: 5 });
        shape(g, [p(0.2, base - 0.02), p(0.98, base - 0.02), p(1.0, base + 0.05), p(0.18, base + 0.05)], "#2a2833", { line: 5 });
        g.restore();
      },
      front: (g, P, s) => {
        // Lenço azul no pescoço e bengala roxa.
        shape(g, [P(-5, 50), P(5, 50), P(3, 56), P(0, 58), P(-3, 56)], "#3d63c9", { line: 0.8 });
        stroke(g, [P(20, 70), P(22, 116)], 1.6 * s, "#8d4fc9", 0.6);
        stroke(g, [P(17, 69), P(20, 70)], 1.6 * s, "#d4a82c", 0.6);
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
        // Cabelo laranja comprido e ondulado, descendo dos lados da cabeça.
        const p = at(b);
        const top = topOf(b) + 0.12;
        shape(
          g,
          [p(0.5, top), p(0.96, top + 0.04), p(1.1, 0.36), p(1.06, 0.62), p(1.16, 0.9), p(1.08, 1.18), p(0.86, 1.1), p(0.14, 1.1), p(-0.08, 1.18), p(-0.16, 0.9), p(-0.06, 0.62), p(-0.1, 0.36), p(0.04, top + 0.04)],
          "#f0802a",
          { shadow: [0.08, 0.04], light: [-0.05, 0.04] },
        );
        strands(
          g,
          [
            [p(-0.06, 0.5), p(-0.12, 0.8), p(-0.02, 1.08)],
            [p(1.06, 0.5), p(1.12, 0.8), p(1.02, 1.08)],
          ],
          "#c45f1a",
          4,
        );
      },
      over: (g, b) => {
        // Mecha de lado caindo na testa.
        const p = at(b);
        const line = lineOf(b);
        shape(g, [p(0.5, line - 0.12), p(0.86, line - 0.1), p(1.0, line + 0.1), p(0.96, line + 0.2), p(0.84, line + 0.04), p(0.6, line - 0.02)], "#f0802a", {
          shadow: [0.12, 0.2],
          light: [-0.1, 0.12],
        });
      },
      front: (g, P, s) => {
        // Log Pose no pulso.
        const [x, y] = P(-18.3, 77);
        g.fillStyle = OUTLINE;
        g.beginPath();
        g.ellipse(x, y, 3 * s, 3 * s, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#7fd0e8";
        g.beginPath();
        g.ellipse(x, y, 2 * s, 2 * s, 0, 0, Math.PI * 2);
        g.fill();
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
        const p = at(b);
        const brim = lineOf(b) + 0.02;
        const top = topOf(b) - 0.26;
        // Galhada saindo pelos lados do chapéu.
        for (const d of [-1, 1]) {
          const x = (f: number) => 0.5 + d * f;
          stroke(g, [p(x(0.34), brim - 0.1), p(x(0.56), top + 0.16), p(x(0.62), top - 0.06)], 9, "#8a5a32", 3);
          stroke(g, [p(x(0.5), top + 0.24), p(x(0.74), top + 0.18)], 7, "#8a5a32", 3);
        }
        // Chapéu rosa alto com a cruz branca.
        shape(g, [p(0.08, brim), p(0.5, brim - 0.06), p(0.92, brim), p(0.5, brim + 0.08)], "#e48aa8");
        shape(g, [p(0.16, brim - 0.02), p(0.18, top + 0.06), p(0.5, top), p(0.82, top + 0.06), p(0.84, brim - 0.02)], "#ee9db8", { shadow: [0.18, 0], light: [-0.12, 0.1] });
        const c = (brim + top) / 2 - 0.02;
        shape(g, [p(0.44, c - 0.13), p(0.56, c - 0.13), p(0.56, c + 0.13), p(0.44, c + 0.13)], "#ffffff", { sharp: true, line: 4 });
        shape(g, [p(0.34, c - 0.04), p(0.66, c - 0.04), p(0.66, c + 0.04), p(0.34, c + 0.04)], "#ffffff", { sharp: true, line: 4 });
        g.fillStyle = "#ffffff";
        g.fillRect(...p(0.44, c - 0.035), b.w * 0.12, b.h * 0.07);
      },
      front: (g, P, s) => {
        // Alças da mochila azul.
        for (const d of [-1, 1]) stroke(g, [P(d * 8, 51), P(d * 7.5, 74)], 2 * s, "#2f5fb0", 0.6);
      },
      run: (g, bob) => {
        g.fillStyle = OUTLINE;
        g.fillRect(19.5, 33 + bob, 7, 10);
        g.fillStyle = "#2f5fb0";
        g.fillRect(20.2, 33.7 + bob, 5.6, 8.6);
        g.fillStyle = "#24498a";
        g.fillRect(20.2, 39 + bob, 5.6, 3.3);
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
      over: (g, b, skin) => {
        const p = at(b);
        const line = lineOf(b);
        // Bandana verde-oliva que acompanha a curva da cabeça, com o nó do lado.
        shape(g, [p(0.0, line + 0.02), p(0.1, line - 0.14), p(0.5, line - 0.2), p(0.9, line - 0.14), p(1.0, line + 0.02), p(0.5, line - 0.04)], "#7d7a3a", {
          shadow: [0, -0.3],
          light: [0, 0.25],
        });
        shape(g, [p(-0.02, line - 0.02), p(-0.14, line + 0.08), p(-0.1, line + 0.16), p(0.04, line + 0.06)], "#6c6930", { line: 5 });
        // Óculos de atirador em cima da bandana.
        for (const x of [0.33, 0.67]) {
          shape(g, [p(x - 0.12, line - 0.2), p(x + 0.12, line - 0.2), p(x + 0.12, line - 0.04), p(x - 0.12, line - 0.04)], "#4c5a62");
          shape(g, [p(x - 0.07, line - 0.16), p(x + 0.07, line - 0.16), p(x + 0.07, line - 0.08), p(x - 0.07, line - 0.08)], "#bfe3ef", { line: 3, light: [-0.3, -0.3] });
        }
        // Nariz comprido.
        const nose = skin ?? "#c98a5a";
        shape(g, [p(0.5, 0.56), p(0.66, 0.57), p(0.98, 0.6), p(1.02, 0.63), p(0.96, 0.66), p(0.66, 0.68), p(0.5, 0.68)], nose, { shadow: [0, -0.35], light: [0, 0.3] });
      },
      front: (g, P, s) => {
        // Alças do macacão e munhequeira listrada.
        for (const d of [-1, 1]) stroke(g, [P(d * 6.5, 51), P(d * 6, 63)], 1.8 * s, "#5e4428", 0.5);
        const [wx, wy] = P(17.6, 74.5);
        g.fillStyle = OUTLINE;
        g.fillRect(wx - 3.6 * s, wy - 0.4 * s, 7.2 * s, 4.8 * s);
        g.fillStyle = "#ffffff";
        g.fillRect(wx - 3 * s, wy, 6 * s, 4 * s);
        g.fillStyle = "#2f5fb0";
        g.fillRect(wx - 3 * s, wy + 1.3 * s, 6 * s, 1.4 * s);
      },
    },
  },
};

/* ---------- Montagem: cabeça com o cabelo novo e os acessórios ---------- */

/** Folga em volta da cabeça para chapéus e cabelo grande (fração da altura da cabeça). */
const PAD_TOP = 0.8;
const PAD_SIDE = 0.45;
const PAD_BOTTOM = 0.35;

const make = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/**
 * Deixa o desenho no mesmo "pixel" das artes: reduz para blocos de `block` pontos e amplia sem
 * suavizar, com bordas firmes (sem meio-transparente).
 */
function pixelate(src: HTMLCanvasElement, block: number) {
  if (block <= 1.2) return src;
  const w = Math.max(1, Math.round(src.width / block));
  const h = Math.max(1, Math.round(src.height / block));
  const small = make(w, h);
  const sg = small.getContext("2d", { willReadFrequently: true })!;
  sg.imageSmoothingEnabled = true;
  sg.imageSmoothingQuality = "high";
  sg.drawImage(src, 0, 0, w, h);
  const img = sg.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
  sg.putImageData(img, 0, 0);
  const out = make(src.width, src.height);
  const og = out.getContext("2d")!;
  og.imageSmoothingEnabled = false;
  og.drawImage(small, 0, 0, src.width, src.height);
  return out;
}

/** Pixel das artes originais, em pontos da imagem da cabeça. */
const ART_PIXEL = 3;

/** Onde está o cabelo da pessoa (topo e a linha da testa no meio), pela máscara. */
function hairBounds(head: { width: number; height: number }, hair: CanvasImageSource | null) {
  const fallback = { top: 0.02, line: 0.3 };
  if (!hair) return fallback;
  const m = make(head.width, head.height);
  const mg = m.getContext("2d", { willReadFrequently: true })!;
  mg.drawImage(hair, 0, 0, head.width, head.height);
  const d = mg.getImageData(0, 0, m.width, m.height).data;
  const has = (x: number, y: number) => d[(y * m.width + x) * 4 + 3] >= 128;
  let top = -1;
  for (let y = 0; y < m.height && top < 0; y++) for (let x = 0; x < m.width; x += 2) if (has(x, y)) { top = y; break; }
  if (top < 0) return fallback;
  // Linha da testa: o cabelo mais baixo na faixa do meio.
  let line = top;
  for (let x = Math.round(m.width * 0.35); x < m.width * 0.65; x += 2)
    for (let y = m.height - 1; y > top; y--) if (has(x, y) && y < m.height * 0.55) { line = Math.max(line, y); break; }
  return { top: top / m.height, line: Math.min(0.45, Math.max(0.15, line / m.height)) };
}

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
  skin?: string,
) {
  const h = head.height;
  const bounds = hairBounds(head, hair);
  const box: HeadBox = { x: h * PAD_SIDE, y: h * PAD_TOP, w: head.width, h, top: h * PAD_TOP + bounds.top * h, line: h * PAD_TOP + bounds.line * h };
  const W = head.width + 2 * h * PAD_SIDE;
  const H = h * (1 + PAD_TOP + PAD_BOTTOM);
  const layer = (draw?: (g: Ctx, b: HeadBox, skin?: string) => void) => {
    if (!draw) return null;
    const l = make(W, H);
    const lg = l.getContext("2d")!;
    draw(lg, box, skin);
    return pixelate(l, ART_PIXEL);
  };
  const c = make(W, H);
  const g = c.getContext("2d")!;
  const behind = layer(outfit.behind);
  if (behind) g.drawImage(behind, 0, 0);
  g.drawImage(outfit.hair ? recolor(head, hair, outfit.hair) : head, box.x, box.y);
  const over = layer(outfit.over);
  if (over) g.drawImage(over, 0, 0);
  return { canvas: c, box };
}

/* ---------- Corpo de frente (pódio) e correndo (pista) ---------- */

/** Escala do desenho: 4 pixels por ponto, como as artes originais. */
const Z = 4;
const S = 1.45;
/** Espaço livre acima do boneco de frente e da corrida, para chapéus. */
const FRONT_PAD = 56 * Z;
export const RUN_PAD = 22 * Z;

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
 * O corpo segue as proporções das artes (ombros largos, braços soltos ao lado, tênis) e sai no
 * mesmo pixel do rosto.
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
  const P = (x: number, y: number): Pt => [cx + x * s * 0.9, y * s];
  const L = 0.9; // contorno do corpo, em pontos
  const fill: Fill = { line: L * 2, shadow: [0.22, 0], light: [-0.16, 0] };

  // Pernas: calça (ou bermuda com a perna de pele) e os pés.
  for (const d of [-1, 1]) {
    const x = (f: number) => d * f;
    if (o.shorts) {
      shape(g, [P(x(1.6), 93), P(x(9.6), 93), P(x(9.2), 108), P(x(2.4), 108)], skin, fill);
    }
    const end = o.shorts ? 95 : 108;
    shape(g, [P(x(0.6), 81), P(x(12.4), 81), P(x(11.4), end), P(x(1.4), end)], o.pants, { ...fill, sharp: true });
    if (o.cuffs) shape(g, [P(x(0.8), end - 2.5), P(x(12), end - 2.5), P(x(12), end + 1), P(x(0.8), end + 1)], o.cuffs, { ...fill, line: L * 1.6 });
    if (o.sandals) {
      shape(g, [P(x(1.6), 107), P(x(10.2), 107), P(x(11.6), 112), P(x(10.6), 115), P(x(1.4), 115), P(x(1), 111)], skin, fill);
      shape(g, [P(x(1), 114), P(x(11.6), 114), P(x(11.6), 116.4), P(x(1), 116.4)], o.sole, { ...fill, sharp: true });
      shape(g, [P(x(2), 108.5), P(x(10.4), 108.5), P(x(10.4), 110.4), P(x(2), 110.4)], o.shoe, { ...fill, sharp: true, line: L * 1.4 });
    } else {
      shape(g, [P(x(1.2), 106), P(x(11), 106), P(x(12.6), 110.5), P(x(12.4), 114.6), P(x(0.8), 114.6), P(x(0.8), 109)], o.shoe, { ...fill, shadow: [0.1, 0.3], light: [-0.1, 0.3] });
      shape(g, [P(x(0.6), 113.4), P(x(12.8), 113.4), P(x(12.8), 116.4), P(x(0.6), 116.4)], o.sole, { ...fill, sharp: true });
    }
  }
  // Vinco entre as pernas e o cinto da calça.
  shape(g, [P(-12.6, 79.6), P(12.6, 79.6), P(12.6, 83.4), P(-12.6, 83.4)], shade(o.pants, 0.85), { ...fill, sharp: true });

  // Braços soltos ao lado do corpo, com as mãos.
  for (const d of [-1, 1]) {
    const x = (f: number) => d * f;
    const sleeve = o.long ? o.shirt : skin;
    shape(g, [P(x(12.5), 54), P(x(17.6), 55), P(x(20), 76), P(x(15.6), 77), P(x(13), 62)], sleeve, fill);
    // Mão.
    shape(g, [P(x(15.4), 76), P(x(20.4), 75.6), P(x(20.6), 81), P(x(18), 82.6), P(x(15.4), 80.6)], skin, fill);
    if (o.long) shape(g, [P(x(15.2), 74.4), P(x(20.4), 73.8), P(x(20.6), 76.4), P(x(15.4), 77)], shade(o.shirt, 0.85), { ...fill, sharp: true });
    else if (!o.sleeveless) shape(g, [P(x(12), 53.6), P(x(18), 54.6), P(x(19.4), 64), P(x(13.6), 65)], o.shirt, fill);
  }

  // Tronco: ombros largos, um pouco mais estreito na cintura.
  const torso: Pt[] = [P(-5.5, 49.5), P(5.5, 49.5), P(12.6, 52), P(14.2, 56), P(13, 66), P(12.6, 81), P(-12.6, 81), P(-13, 66), P(-14.2, 56), P(-12.6, 52)];
  if (o.open) {
    shape(g, torso, skin, fill);
    for (const d of [-1, 1]) {
      const x = (f: number) => d * f;
      shape(g, [P(x(5.5), 49.5), P(x(12.6), 52), P(x(14.2), 56), P(x(13), 66), P(x(12.6), 81), P(x(5.4), 81), P(x(4), 62), P(x(2.6), 52)], o.shirt, { ...fill, sharp: true });
    }
  } else {
    shape(g, torso, o.shirt, fill);
    // Gola.
    shape(g, [P(-4.6, 49.6), P(4.6, 49.6), P(2.4, 53.6), P(0, 54.4), P(-2.4, 53.6)], skin, { ...fill, line: L * 1.4 });
  }

  const pr = o.print;
  const dot = (x: number, y: number, w: number, h: number, color: string) => {
    const [px, py] = P(x, y);
    g.fillStyle = color;
    g.fillRect(px, py, w * s, h * s);
  };
  if (pr?.kind === "buttons") [58, 64, 70, 76].forEach((y) => [-4.6, 3.4].forEach((x) => dot(x, y, 1.3, 1.3, pr.color)));
  if (pr?.kind === "zip") dot(-0.4, 53, 0.9, 27, pr.color);
  if (pr?.kind === "palms")
    [[-10, 58], [-7, 69], [8, 57], [9, 71], [-10, 76], [7, 64]].forEach(([x, y]) => {
      dot(x - 1.2, y, 2.6, 0.9, pr.color);
      dot(x - 0.2, y, 0.7, 2.2, shade(pr.color, 0.7));
    });
  if (pr?.kind === "stripes")
    [57, 63, 69, 75].forEach((y) => {
      g.save();
      smoothPath(g, torso);
      g.clip();
      dot(-16, y, 32, 1.2, pr.color);
      g.restore();
    });
  if (o.sash) {
    shape(g, [P(-13, 78.6), P(13, 78.6), P(13, 83), P(-13, 83)], o.sash, { ...fill, sharp: true });
    shape(g, [P(-11, 82), P(-8, 82), P(-7.5, 90), P(-10.8, 89)], o.sash, { ...fill, sharp: true });
  }

  // Pescoço.
  shape(g, [P(-3.4, 45), P(3.4, 45), P(3.6, 51), P(-3.6, 51)], skin, { ...fill, sharp: true });
  o.front?.(g, P, s);

  // O corpo sai no mesmo pixel do rosto.
  const k = headUnits / head.box.h;
  const body = pixelate(c, ART_PIXEL * k * Z);
  const out = make(c.width, c.height);
  const og = out.getContext("2d")!;
  og.drawImage(body, 0, 0);
  og.scale(Z, Z);
  og.translate(0, top);
  og.imageSmoothingQuality = "high";
  const hw = head.canvas.width * k;
  const hh = head.canvas.height * k;
  const neck = 49 * s + head.box.h * k * PAD_BOTTOM;
  og.drawImage(head.canvas, cx - hw / 2, neck - hh, hw, hh);
  return { canvas: out, pad: Math.round((top + 49 * s - headUnits) * Z) };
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
    // Mesmo pixel do rosto, como nas artes originais.
    sg.drawImage(pixelate(cv, ART_PIXEL * k2 * Z), k * 64 * Z, 0);
  }
  return strip;
}

