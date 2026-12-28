// The picture and everything that moves in it. It knows nothing about the recordings: it gets a crowd,
// and is told who hangs on the sleeve. Several canvases, because painting pixels is the expensive part:
// the crowd is drawn when it changes, the sky above it only while somebody crosses it, and her and the
// strip in front only while something there moves.
import { bareArm, clamp, CUFF, helper, lerp, limpPoints, paper, parcel, person, seat, SHADE, shoulderAt, sleeve, sleevePoints, sofa, stranger, tool, type Arms, type C, type Her, type Pt } from "./draw.ts";

/** kind: 0 orders, 1 changes, 2 checks, 3 somebody else's things. */
export interface Member { gift: boolean; note: boolean; kind: number }
export interface Box { tag: string; approved: boolean }
export interface Els { root: HTMLElement; crowd: HTMLCanvasElement; seat: HTMLCanvasElement; sky: HTMLCanvasElement; her: HTMLCanvasElement; hero: HTMLCanvasElement; band: HTMLCanvasElement; said: HTMLElement; says: HTMLElement; field: HTMLElement; hud: HTMLElement }

type Mode = "home" | "go" | "tug" | "hero" | "heap" | "sit";
interface Agent { i: number; mode: Mode; next: Mode; x: number; y: number; h: number; hx: number; hy: number; box: number; run: number; face: number; spin: number; off: number; t0: number; d: number; x0: number; y0: number; h0: number; arc: number; sx: number; fresh: boolean; size: number }
interface Tween { x0: number; y0: number; h0: number; x: number; y: number; h: number; t: number; d: number; e: (t: number) => number; slide?: boolean }
export interface Hero { i: number; x: number; y: number; h: number; run: number; arms: Arms; look: "her" | "you" | "away" | "note" | "no"; lean: number; tilt?: number; face: number; sx: number; sy: number; mood: number; box: Box | null; paper: boolean; joy: number; moving: boolean; tw: Tween | null; sit: boolean }
interface View { cv: HTMLCanvasElement; c: CanvasRenderingContext2D; x: number; y: number; w: number; h: number; blank: boolean; sig: string }

const ease = { io: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2), out: (t: number) => 1 - (1 - t) ** 3, in: (t: number) => t * t };
/** Three heights, each drawn once, so the crowd is only ever stamped. */
const SIZES = [0.9, 1.01, 1.13];
export type Stage = ReturnType<typeof createStage>;

export function createStage(els: Els, still: boolean) {
  let W = 0, H = 0, D = 1, slow = false, lag = 0, clock = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const view = (cv: HTMLCanvasElement): View => ({ cv, c: cv.getContext("2d")!, x: 0, y: 0, w: 0, h: 0, blank: true, sig: "" });
  const crowdV = view(els.crowd), sky = view(els.sky), seatV = view(els.seat), herV = view(els.her), heroV = view(els.hero), bandV = view(els.band);
  let members: Member[] = [], A: Agent[] = [], cols = 21, rows = 9, cellAt: number[] = [], cellOf: number[] = [], byDepth: number[] = [];
  let line: number[] = [], len = 0, vel = 0, hero: Hero | null = null, giftsOut = false, notesAt = 0, crowdDirty = true, crowdTick = 0;
  let torn = 0, sewn = false, strain = 0, loose: { a: Pt; b: Pt; t: number; back: boolean; a0: Pt; b0: Pt } | null = null;
  let arm: { x: number; to: number; note: boolean } | null = null, scraps: { x: number; y: number; t: number } | null = null, pointer: { x: number; y: number } | null = null, hover: number | null = null, dragging = false;
  let feet: number[] = [], kept = 0, drawnAt = 0, turn = 0, halfAt = -1;
  const yes = new Set<number>(), no = new Set<number>();
  const her: Her = { lean: 0, annoy: 0, lx: 0.6, ly: 0.2, sip: 0, slosh: 0, blink: 0, shock: 0, nod: 0, hide: 0 };
  const goal = { sip: 0, shock: 0, nod: 0, annoy: 0, hide: 0, peek: 0 };
  let L = { s: 1, wide: true, px: 0, py: 0, k: 20, hh: 172, gy: 0, ask: 42, row: 34, fx: 0, fw: 0, fy: 0, fb: 0, fh: 35, saidX: 0, saidY: 0, saidW: 0, r: 22, rest: 0, sayX: 0, sayB: 0, sayW: 0, tx: 0, cuff: [0, 0] as Pt };

  // ---- places ------------------------------------------------------------------------------------------
  function layout() {
    W = els.root.clientWidth; H = els.root.clientHeight; D = Math.min(slow ? 1.5 : 2, devicePixelRatio || 1); if (W < 900) D = Math.min(1.5, D);
    // Words, numbers and the lever come first: they take the room they need, and the picture gets what is left above them.
    const wide = W >= 900 || W > H * 1.15, short = wide && H < 500, low = !wide && H < 640, n = Math.max(1, members.length), root = els.root, title = root.querySelector("h1")!, small = root.querySelector<HTMLElement>(".small-line")!;
    const most1 = Math.min(W / 1440, H / 840, 1.5), type = short ? 0.5 : wide ? Math.max(0.72, most1) : 0.74, below = (el: HTMLElement) => el.offsetTop + el.offsetHeight;
    root.style.setProperty("--s", String(type)); root.dataset.wide = String(wide); root.dataset.short = String(short); root.dataset.low = String(low); root.dataset.stack = String(wide && !short && W - 624 * most1 < 620);
    small.style.top = ""; els.hud.style.left = wide ? 580 * most1 + "px" : ""; if (!wide) small.style.top = below(title) + 2 + "px";
    const head = Math.max(below(title), below(small));
    if (wide) {
      const s = Math.max(0.2, Math.min(most1, (els.hud.offsetTop - head) / 488)), x = 580 * s; els.hud.style.left = x + "px";
      const gy = els.hud.offsetTop - 18 * s, saidY = Math.max(head + 32 * type, gy - 468 * s);
      L = { s, wide, px: -12 * s, py: gy - 428 * s, k: 0, hh: 172 * s, gy, ask: 44 * s, row: 34 * s, fx: x, fw: W - x - 44 * s, fy: Math.max(saidY + 50 * type, gy - 392 * s), fb: gy - 140 * s, fh: 0, saidX: 356 * s, saidY, saidW: Math.min(W - 400 * s, Math.max(940 * s, 440)), r: 0, rest: 0, sayX: 640 * s, sayB: gy + 12 * s, sayW: Math.min(Math.max(560 * s, short ? 620 : 420), W - 660 * s), tx: 0, cuff: [0, 0] };
    } else {
      // A phone browser's own bars leave little height: she gets smaller and the crowd closes up, so that the lever stays on the screen.
      const top = head + (low ? 10 : 20), foot = els.hud.offsetTop - 8, s = clamp(Math.min((foot - top - (low ? 96 : 150)) / 660, W / 780), low ? 0.27 : 0.34, 0.86), f = top + 660 * s;
      // She sits high on a sofa; the sleeve comes down beside her in folds, so all of it is seen; they step up in front.
      L = { s, wide, px: -56 * s, py: top, k: 0, hh: 184 * s, gy: f, ask: 54 * s, row: 0, fx: W * 0.035, fw: W * 0.93, fy: f + (low ? 26 : 36), fb: foot, fh: 0, saidX: 306 * s, saidY: top + 96 * s, saidW: W - 306 * s - 12, r: 0, rest: 0, sayX: 0, sayB: f + 4, sayW: 0, tx: 0, cuff: [0, 0] };
    }
    L.cuff = [CUFF[0] * L.s + L.px, CUFF[1] * L.s + L.py];
    L.tx = L.cuff[0] + (wide ? 58 : -120) * L.s;
    if (!wide) { L.sayX = L.tx + 120 * L.s; L.sayW = W - L.sayX - 8; L.r = 46 * L.s; L.rest = L.gy - L.hh * 0.94; fold(); }
    // the crowd: as many columns as make its cells roomy
    if (L.fb < L.fy + 30) L.fb = L.fy + 30; const h = L.fb - L.fy; cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * L.fw) / Math.max(40, h) * (wide ? 0.76 : 0.58))))); if (n <= (wide ? 12 : 6)) cols = n; rows = Math.ceil(n / cols);
    const cw = L.fw / cols, ch = rows > 1 ? h / (rows - 1) : Math.max(50, h); L.fh = Math.min(cw * 0.9, ch * (wide ? 1.04 : 1.62), 74 * L.s + 10);
    const lift = rows > 1 ? 0 : h / 2;
    places();
    for (const a of A) {
      const q = ((a.i * 7919) % 97) / 97 - 0.5, z = ((a.i * 104729) % 89) / 89 - 0.5, col = cellOf[a.i] % cols, r = Math.floor(cellOf[a.i] / cols);
      a.hx = L.fx + (col + 0.5 + q * 0.42 + (cols > 4 ? (r % 2 ? 0.24 : -0.24) : 0)) * cw; a.hy = L.fy + r * ch + z * (wide ? 0.62 : 0.3) * Math.min(ch, L.fh) + lift;
      if (a.mode === "home") { a.x = a.hx; a.y = a.hy; a.h = L.fh * a.size; }
    }
    byDepth = A.map((a) => a.i).sort((a, b) => A[a].hy - A[b].hy);
    const most = Math.max(1, fullest); L.k = wide ? Math.min(20.6 * L.s, (W - L.cuff[0] - 60 * L.s) / (most + 0.6)) : Math.min(60 * L.s, trail.length / (most + 0.6)); if (most < 12) L.k = Math.min((wide ? W - L.cuff[0] : trail.length) / (most + 1.5), 120 * L.s), (L.ask = 76 * L.s), (L.row = wide ? 44 * L.s : 0);
    const fit = (v: View, x: number, y: number, w: number, hh: number) => {
      x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y)); w = Math.min(W - x, Math.ceil(w)); hh = Math.min(H - y, Math.ceil(hh));
      Object.assign(v, { x, y, w, h: hh, blank: true, sig: "" }); v.cv.width = Math.max(1, Math.round(w * D)); v.cv.height = Math.max(1, Math.round(hh * D));
      Object.assign(v.cv.style, { left: x + "px", top: y + "px", width: w + "px", height: hh + "px" });
    };
    const split = L.cuff[0] + 8 * L.s;
    fit(crowdV, L.fx - cw * 0.6, L.fy - L.fh * 2.3, L.fw + cw * 1.2, L.fb - L.fy + L.fh * 2.6);
    fit(seatV, 0, L.py + 160 * L.s, split, 490 * L.s); begin(seatV); seatV.c.translate(L.px, L.py); seatV.c.scale(L.s, L.s); (wide ? seat : sofa)(seatV.c);
    if (wide) { fit(herV, 0, L.py - 46 * L.s, split, (kept ? 710 : 580) * L.s); fit(bandV, split, L.cuff[1] - 156 * L.s, W, L.gy - L.cuff[1] + 184 * L.s); fit(sky, split, L.fy - 130 * L.s, W, bandV.y - (L.fy - 130 * L.s)); }
    else { fit(herV, 0, L.py - 40 * L.s, split, L.gy + 14 - L.py + 40 * L.s); fit(bandV, split, L.cuff[1] - 130 * L.s, W, L.gy + 14 - L.cuff[1] + 130 * L.s); fit(sky, 0, L.gy + 14, W, L.fb + 16 - L.gy - 14); }
    const F = els.field.style; F.left = L.fx - 6 + "px"; F.top = L.fy - L.fh - 8 + "px"; F.width = L.fw + 12 + "px"; F.height = L.fb - L.fy + L.fh + 18 + "px";
    els.said.style.maxWidth = L.saidW + "px";
    if (hero) { hero.tw = null; hero.x = L.tx; hero.y = L.gy; hero.h = L.hh; }
    // whoever steps forward has a small canvas of its own, which is moved instead of repainting the big ones
    const hw = Math.ceil(L.hh * 2.5), hh = Math.ceil(L.hh * 2.45); Object.assign(heroV, { w: hw, h: hh, blank: false }); heroV.cv.width = hw * D; heroV.cv.height = hh * D; Object.assign(heroV.cv.style, { left: "0", top: "0", width: hw + "px", height: hh + "px" });
    packs.clear(); for (const b of boxes) priced(b);
    sprites(); crowdDirty = true; drawnAt = 0; place();
  }
  /** On a narrow screen the sleeve goes to the edge, round, back and round again. One point every 4 pixels: x, y, which way. */
  let trail: { p: [number, number, number][]; length: number } = { p: [], length: 0 };
  function fold() {
    const [x0, y0] = L.cuff, r = L.r, right = W - r - 26 - 12 * L.s, left = x0 + r + 6, p: [number, number, number][] = []; let x = x0, y = y0, way = 1;
    for (let leg = 0; leg < 3; leg++) {
      const to = way > 0 ? right : left; while ((to - x) * way > 0) { p.push([x, y, way]); x += 4 * way; } x = to;
      if (leg < 2) { const n = Math.round((Math.PI * r) / 4); for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; p.push([x + Math.sin(a) * r * way, y + r - Math.cos(a) * r, i < n / 2 ? way : -way]); } y += 2 * r; way = -way; }
    }
    trail = { p, length: p.length * 4 };
  }
  const along = (d: number): [number, number, number] => trail.p[Math.max(0, Math.min(trail.p.length - 1, Math.round(d / 4)))] ?? [L.cuff[0], L.cuff[1], 1];
  /** Mixed seats; the yellow ones well apart, so six read as six. */
  function places() {
    const n = cols * rows, N = A.length, gifts = A.filter((a) => members[a.i].gift), spread = gifts.map((_, k) => { const [x, y] = [[0.1, 0.45], [0.3, 0.8], [0.42, 0.18], [0.6, 0.58], [0.78, 0.1], [0.93, 0.7]][k % 6]; return Math.min(N - 1, Math.floor(x * cols) + Math.floor(y * rows) * cols); }).map((c, k, all) => (all.indexOf(c) === k ? c : -1));
    const free = Array.from({ length: Math.min(n, N) }, (_, x) => x).filter((x) => !spread.includes(x)); let s = 11;
    for (let i = free.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [free[i], free[j]] = [free[j], free[i]]; }
    cellOf = []; cellAt = Array(n).fill(-1); let g = 0;
    for (const a of A) { let c = members[a.i].gift && g < spread.length ? spread[g++] : -1; if (c < 0) c = free.pop() ?? a.i; cellOf[a.i] = c; cellAt[c] = a.i; }
  }
  let S: { sheets: { o: OffscreenCanvas; cw: number; ch: number }[]; tug: OffscreenCanvas; dash: OffscreenCanvas; tw: number; th: number; box: OffscreenCanvas; pack: OffscreenCanvas; note: OffscreenCanvas };
  function sprites() {
    // one row per job, with its sign already on the belly, and one row with arms up
    const sheets = SIZES.map((size) => {
      const h = L.fh * D * size, cw = Math.ceil(h * 1.1), ch = Math.ceil(h * 1.35), o = new OffscreenCanvas(cw * 18, ch * 5), k = o.getContext("2d")!;
      for (let j = 0; j < 18; j++) for (let row = 0; row < 5; row++) {
        const x = cw * (j + 0.5), y = ch * (row + 1) - 2 * D; helper(k, x, y, h, { lx: ((j % 9) % 3) - 1, ly: Math.floor((j % 9) / 3) - 1, blink: j > 8 ? 1 : 0, arms: row > 3 ? "hold" : "down" });
        if (row < 4 && L.fh > 26) tool(k, x, y - h * 0.2, h * 0.95, row);
      }
      return { o, cw, ch };
    });
    const u = L.ask * D, tw = Math.ceil(u * 1.7), th = Math.ceil(u * 1.3), tug = new OffscreenCanvas(tw * 8, th * 2), kt = tug.getContext("2d")!, dash = new OffscreenCanvas(tw * 8, th * 4), kd = dash.getContext("2d")!;
    for (let j = 0; j < 8; j++) {
      for (const b of [0, 1]) helper(kt, tw * (j + 0.5), th * (b + 1) - 3 * D, u, { arms: "pull", lean: 0.23 + (j / 7) * 0.18, lx: -1, ly: -0.1, blink: b });
      for (let v = 0; v < 4; v++) { const f = v % 2 ? 1 : -1; helper(kd, tw * (j + 0.5), th * (v + 1) - 3 * D, u, { run: (j / 8) * Math.PI * 2, face: f, lx: f, lean: f * 0.12, arms: v > 1 ? "hold" : "down" }); }
    }
    const small = (f: (k: C, x: number, y: number, s: number) => void, s: number) => { const q = new OffscreenCanvas(Math.max(1, Math.ceil(s * 1.3)), Math.max(1, Math.ceil(s * 1.4))); f(q.getContext("2d")!, q.width / 2, q.height, s); return q; };
    const pack = small((k, x, y, s) => parcel(k, x, y - 1, s), L.ask * 0.8 * D);
    S = { sheets, pack, tug, dash, tw, th, box: small((k, x, y, s) => parcel(k, x, y - 1, s), L.fh * 1.35 * D), note: small((k, x, y, s) => paper(k, x, y / 2, s, 0.12), L.fh * 0.8 * D) };
  }
  /** A parcel with its price, painted once before the film needs it: lettering is slow the first time. */
  const packs = new Map<string, ImageBitmap>();
  function priced(b: Box) {
    const key = b.tag + b.approved, had = packs.get(key); if (had) return had;
    const w = L.hh * 0.86, o = new OffscreenCanvas(Math.ceil(w * 1.3 * D), Math.ceil(w * 1.1 * D)), k = o.getContext("2d")!; k.scale(D, D); parcel(k, w * 0.65, w * 1.08, w, b.tag, b.approved);
    const made = o.transferToImageBitmap(); packs.set(key, made); return made;
  }
  /** Bubbles sit beside whoever is speaking. */
  const pop = { said: 1, says: 1 }; const at = { said: [0, 0], says: [0, 0] };
  function place() {
    const a = els.said, b = els.says, floor = els.hud.offsetTop - 6, under = !L.wide && b.classList.contains("case");
    // No bubble ever reaches the sentence, the numbers or the lever. If it is too tall it moves up; if there is no room above either, it gets smaller.
    for (const size of [1, 0.9, 0.8, 0.7, 0.6]) {
      for (const el of [a, b]) el.style.fontSize = size === 1 ? "" : `max(12px, calc(var(--say) * ${size}))`;
      if (!a.hidden) at.said = [L.saidX, Math.max(L.wide ? L.saidY - 26 : L.py - 6, Math.min(L.saidY - a.offsetHeight / 2, floor - a.offsetHeight))];
      if (b.hidden) break;
      b.style.maxWidth = (under ? W - 24 : L.sayW) + "px";
      const least = a.hidden ? 0 : at.said[1] + a.offsetHeight + 6, wish = under ? L.gy + 16 : Math.min(L.sayB - b.offsetHeight, L.gy - L.hh * 0.56 - b.offsetHeight / 2);
      at.says = [under ? 12 : Math.max(8, Math.min(W - b.offsetWidth - 8, hero ? L.sayX + (hero.tw?.x ?? hero.x) - L.tx : L.wide ? L.cuff[0] + len + L.ask * 1.6 : L.sayX)), Math.min(floor - b.offsetHeight, Math.max(least, wish))];
      if (at.says[1] >= least) break;
    }
    bubbles();
  }
  function bubbles() {
    for (const k of ["said", "says"] as const) {
      const el = els[k]; if (el.hidden) continue; const p = pop[k], q = p >= 1 || still ? 1 : 1 + Math.pow(2, -9 * p) * Math.sin((p * 8 - 0.75) * 2.09) * 0.5;
      el.style.transform = `translate(${(k === "said" ? Math.max(0, Math.min(W - el.offsetWidth - 8, at[k][0] + her.lean * (L.wide ? 60 : 110) * L.s)) : at[k][0]).toFixed(1)}px,${at[k][1].toFixed(1)}px) scale(${(0.72 + 0.28 * q).toFixed(3)})`;
    }
  }

  // ---- moving ------------------------------------------------------------------------------------------
  let fullest = 43, boxes: Box[] = [];
  function travel(a: Agent, next: Mode, d: number, arc = 0, delay = 0) { if (a.mode === "home" || next === "home") crowdDirty = true; Object.assign(a, { mode: "go", next, x0: a.x, y0: a.y, h0: a.h, t0: clock + delay, d: still ? 0 : d, arc, spin: 0 }); }
  function tugSpot(a: Agent) {
    const n = line.length, j = line.indexOf(a.i), back = j % 2;
    if (!L.wide) { const q = along((len * (j + 0.5)) / Math.max(1, n)); a.face = q[2]; return { x: q[0] + q[2] * L.ask * 0.3, y: q[1] + L.ask * (back ? 0.34 : 0.62), h: L.ask }; }
    const x = L.cuff[0] + len * ((j + 0.5) / Math.max(1, n)) + L.ask * 0.55;
    return { x, y: sleeveY(x - L.ask * 0.4) + (back ? -L.s * 4 : L.row), h: L.ask };
  }
  let pts: [number, number, number][] = [];
  const sleeveY = (x: number) => { for (let i = pts.length - 1; i > 0; i--) if (pts[i - 1][0] <= x) return pts[i][1]; return L.cuff[1]; };
  const attached = () => line.reduce((n, i) => n + (A[i].mode === "tug" || (A[i].mode === "hero" && hero?.arms === "pull") ? 1 : 0), 0);
  /** These, and only these, hang on the sleeve. */
  function pull(list: number[], stagger = 0.022, d = 0.55) {
    const want = new Set(list), fling = line.length > 8 && list.length < line.length / 2;
    line.filter((i) => !want.has(i)).forEach((i, j) => { if (A[i].mode !== "hero") travel(A[i], "home", 0.5 + rnd() * 0.4, fling ? (60 + rnd() * 150) * (L.wide ? L.s : 0.5) : 0, fling ? rnd() * 0.08 : j * 0.01); });
    const add = list.filter((i) => !line.includes(i)); line = [...line.filter((i) => want.has(i)), ...add];
    if (torn && !line.length) mend();
    add.forEach((i, j) => { if (A[i].mode !== "hero") travel(A[i], torn ? "heap" : "tug", d + rnd() * 0.25, 0, j * stagger); });
    if (torn && line.length && line.length <= 30) mend();
  }
  const heapSpot = (a: Agent) => { if (!L.wide) { const u = ((a.i * 7919) % 101) / 101, v = ((a.i * 104729) % 97) / 97, l = L.cuff[0] + 30 * L.s; return { x: l + u * (W - l - 34 * L.s), y: L.rest - v * 130 * L.s, h: L.ask }; }
    const u = ((a.i * 7919) % 101) / 101, v = ((a.i * 104729) % 97) / 97, l = L.wide ? L.cuff[0] + 380 * L.s : L.cuff[0] + 40 * L.s; return { x: l + u * (W - l - 40 * L.s), y: L.gy - v * (L.wide ? 74 : 110) * L.s, h: L.ask }; };
  /** Something gives: the sleeve comes off at the shoulder and they all sit down with it. */
  function rip() {
    if (torn) return; torn = 1; sewn = true; strain = 0; const sh = pts[0] ?? [0, 0, 0], y = L.wide ? L.gy - 20 * L.s : L.rest, l = L.wide ? L.cuff[0] + 440 * L.s : L.cuff[0] + 34 * L.s, end = L.wide ? [L.cuff[0] + len, L.cuff[1]] : along(len);
    loose = { a0: [sh[0], sh[1]], b0: [end[0], end[1]], a: [l, y], b: [Math.min(W - 40 * L.s, l + 330 * L.s), y], t: clock, back: false }; len = 0; vel = 0; goal.shock = 1; her.shock = 1;
    for (const i of line) if (A[i].mode !== "hero") travel(A[i], "heap", 0.5 + rnd() * 0.35, (50 + rnd() * 130) * L.s, rnd() * 0.06);
  }
  function mend() {
    if (!torn || !loose || loose.back) return; const [a, b] = looseNow(); loose = { a0: a, b0: b, a, b, t: clock, back: true };
    for (const i of line) if (A[i].mode === "heap" || (A[i].mode === "go" && A[i].next === "heap")) travel(A[i], "tug", 0.5, 0, 0.25);
  }
  const looseNow = (): [Pt, Pt] => {
    if (!loose) return [[0, 0], [0, 0]]; const u = still ? 1 : clamp((clock - loose.t) / 0.5), e = loose.back ? ease.io(u) : ease.in(u), sh = shoulderAt(her), A1: Pt = loose.back ? [sh[0] * L.s + L.px, sh[1] * L.s + L.py] : loose.a, B1: Pt = loose.back ? L.cuff : loose.b;
    return [[lerp(loose.a0[0], A1[0], e), lerp(loose.a0[1], A1[1], e)], [lerp(loose.b0[0], B1[0], e), lerp(loose.b0[1], B1[1], e)]];
  };

  /** One helper leaves its place and comes forward: nearer means bigger. */
  function bring(i: number, from?: Partial<Hero>) {
    if (hero) away(0.45); const a = A[i]; if (a.mode === "home") crowdDirty = true; a.mode = "hero";
    hero = { i, x: a.x, y: a.y, h: a.h || L.fh, run: 0, arms: "down", look: "her", lean: 0, face: -1, sx: 1, sy: 1, mood: 0, box: null, paper: false, joy: 0, moving: false, tw: null, sit: false, ...from }; return hero;
  }
  function away(d = 0.6, leave = false, sit = false) {
    if (!hero) return; const a = A[hero.i]; Object.assign(a, { x: hero.x, y: hero.y, h: hero.h }); hero = null;
    if (sit) { line = line.filter((i) => i !== a.i); a.sx = L.wide ? L.tx + (330 + feet.length * 62) * L.s : W - (40 + feet.length * 46) * L.s; feet.push(a.i); travel(a, "sit", d); return; }
    if (line.includes(a.i) && !leave) travel(a, torn ? "heap" : "tug", d); else { line = line.filter((i) => i !== a.i); travel(a, "home", d); }
  }
  function go(x: number, y: number, h: number, d: number, e: keyof typeof ease = "io", slide = false) { if (hero) hero.tw = { x0: hero.x, y0: hero.y, h0: hero.h, x, y, h, t: clock, d: still ? 0.001 : d, e: ease[e], slide }; return d; }

  function step(dt: number) {
    clock += dt;
    for (const a of A) {
      if (a.mode === "go") {
        const u = a.d ? clamp((clock - a.t0) / a.d) : 1; if (clock < a.t0) continue;
        const e = ease.io(u), to = a.next === "tug" ? tugSpot(a) : a.next === "heap" ? heapSpot(a) : a.next === "sit" ? { x: a.sx, y: L.gy, h: L.ask * 1.15 } : { x: a.hx, y: a.hy, h: L.fh * a.size };
        a.face = to.x < a.x0 ? -1 : 1; a.run += dt * 24; a.x = lerp(a.x0, to.x, e); a.y = lerp(a.y0, to.y, e) - Math.sin(Math.PI * u) * a.arc; a.h = lerp(a.h0, to.h, e); a.spin = a.arc ? u * Math.PI * 2 * (a.i % 2 ? 1 : -1) : 0;
        if (u >= 1) { a.mode = a.next; a.spin = 0; if (a.mode === "tug") vel += 26 * L.s; if (a.mode === "home") { crowdDirty = true; a.fresh = true; } }
      } else if (a.mode === "tug") { const to = tugSpot(a), q = 1 - Math.exp(-dt * 16); a.x = lerp(a.x, to.x, q); a.y = lerp(a.y, to.y, q); a.h = to.h; }
      else if (a.mode === "heap") { const to = heapSpot(a); a.x = to.x; a.y = to.y - (still ? 0 : Math.max(0, Math.sin(clock * 5 + a.i * 1.7)) * 5 * L.s); }
      const want = members[a.i].gift && giftsOut && !no.has(a.i) && (!yes.has(a.i) || a.mode === "home") && a.mode !== "hero" ? 1 : 0;
      if (a.box !== want) { a.box = still ? want : clamp(a.box + (want ? dt * 5 : -dt * 7)); if (a.mode === "home") crowdDirty = true; }
    }
    if (notesAt && clock - notesAt < 2.6) crowdDirty = true;
    if (nerves || curious) crowdDirty = true;
    if (!still && !focus && clock - yawn.t > 4.5) { const i = Math.floor(rnd() * A.length); if (A[i]?.mode === "home") yawn = { i, t: clock }; }
    // the sleeve: exactly one notch longer for every helper hanging on it
    const n = torn ? 0 : attached(), want = n * L.k + (hero?.arms === "pull" && !torn ? Math.max(0, Math.sin(clock * 13)) * 9 * L.s : 0);
    if (still) { len = want; vel = 0; } else if (dt > 0) {
      const up = want > len; let m = Math.ceil(dt / 0.008); const h = dt / m; while (m--) { vel += ((want - len) * (up ? 110 : 260) - vel * (up ? 16 : 13)) * h; len += vel * h; }
      if (len < -26 * L.s) { len = -26 * L.s; vel = Math.abs(vel) * 0.3; }
    }
    if (loose && !loose.back && clock - loose.t > 1) goal.shock = 0;
    if (loose?.back && clock - loose.t > 0.5) { loose = null; torn = 0; vel = 60 * L.s; }
    const q = 1 - Math.exp(-dt * (still ? 1e3 : 7)), full = clamp(len / (L.k * Math.max(12, fullest)));
    her.lean = lerp(her.lean, torn ? 0 : Math.max(n ? full * (L.wide ? 1 : 0.42) : 0, goal.peek * (0.42 + (still ? 0 : Math.sin(clock * 2.6) * 0.06))), q); her.annoy = lerp(her.annoy, Math.max(goal.annoy, Math.min(1, line.length / 20)), q); her.slosh = lerp(her.slosh, clamp(vel / (900 * L.s), -1, 1), 0.5);
    for (const k of ["sip", "shock", "nod", "hide"] as const) her[k] = lerp(her[k], goal[k], 1 - Math.exp(-dt * (still ? 1e3 : k === "sip" ? 4 : k === "hide" ? 9 : 14)));
    const eye = hero ?? (torn && loose ? { x: loose.a[0], y: loose.a[1] } : n ? { x: L.cuff[0] + len * 0.6, y: L.cuff[1] } : { x: W * 0.7, y: L.fy });
    her.lx = lerp(her.lx, clamp((eye.x - 140 * L.s) / (420 * L.s), -0.2, 1), q); her.ly = lerp(her.ly, clamp((eye.y - L.py - 110 * L.s) / (360 * L.s) - 0.2, -0.4, 1), q);
    her.blink = !still && clock % 3.7 < 0.13 ? 1 : 0;
    if (arm) arm.x = still ? arm.to : lerp(arm.x, arm.to, 1 - Math.exp(-dt * 8));
    if (hero) {
      const w = hero.tw, ox = hero.x; if (w) { const u = clamp((clock - w.t) / w.d), e = w.e(u); hero.x = lerp(w.x0, w.x, e); hero.y = lerp(w.y0, w.y, e); hero.h = lerp(w.h0, w.h, e); hero.moving = !w.slide && u < 1; if (u >= 1) hero.tw = null; } else hero.moving = false;
      const dx = (hero.x - ox) / (dt || 1); if (hero.moving) { hero.run += dt * (15 + Math.min(12, Math.abs(dx) / (60 * L.s))); if (Math.abs(dx) > 20) hero.face = dx > 0 ? 1 : -1; }
      hero.lean = lerp(hero.lean, hero.tilt ?? clamp(dx / (2600 * L.s), -0.3, 0.3), 1 - Math.exp(-dt * 14)); hero.sx = lerp(hero.sx, 1, 1 - Math.exp(-dt * 9)); hero.sy = lerp(hero.sy, 1, 1 - Math.exp(-dt * 9));
    }
    let moving = her.lean > 0.002 && !els.said.hidden; for (const k of ["said", "says"] as const) if (pop[k] < 1) { pop[k] = Math.min(1, pop[k] + dt / 0.5); moving = true; } if (moving) bubbles();
  }

  // ---- painting ----------------------------------------------------------------------------------------
  const begin = (v: View) => { v.c.setTransform(1, 0, 0, 1, 0, 0); v.c.clearRect(0, 0, v.cv.width, v.cv.height); v.c.setTransform(D, 0, 0, D, -v.x * D, -v.y * D); };
  function gaze(a: Agent, x: number, y: number) { const dx = x - a.x, dy = y - a.y + a.h * 0.6, m = Math.hypot(dx, dy) || 1; return Math.round((dx / m) * 1.1) + 1 + (Math.round((dy / m) * 1.1) + 1) * 3; }
  const stamp = (c: C, v: View, a: Agent, x: number, y: number, col: number) => {
    const { o, cw, ch } = S.sheets[SIZES.indexOf(a.size)], px = Math.round((x - v.x) * D - cw / 2), py = Math.round((y - v.y + 2) * D - ch);
    c.drawImage(o, col * cw, (a.box > 0.5 ? 4 : members[a.i].kind) * ch, cw, ch, px / D + v.x, py / D + v.y, cw / D, ch / D);
  };
  let nerves: Set<number> | null = null, curious = false, yawn = { i: -1, t: -9 }, focus = false;
  function drawCrowd() {
    const v = crowdV, c = v.c; begin(v); c.fillStyle = SHADE;
    for (const a of A) { c.beginPath(); c.ellipse(a.hx, a.hy, L.fh * 0.3, L.fh * 0.085, 0, 0, 7); c.fill(); }
    const eye = pointer ?? (hero ? { x: hero.x, y: hero.y - hero.h / 2 } : { x: L.tx, y: L.cuff[1] }), beat = Math.round(clock * 9);
    for (const i of byDepth) {
      const a = A[i]; if (a.mode !== "home" || i === hover) continue;
      const m = members[i], h = a.h, k = h / L.fh, scared = nerves?.has(i) && !still, x = a.x + (scared ? ((beat + i) % 2 ? 1.6 : -1.6) * L.s : 0), y = a.y - (curious && !still && a.off > 0.5 ? Math.max(0, Math.sin(clock * 7 + i)) * h * 0.34 : 0);
      if (yawn.i === i && clock - yawn.t < 1.3 && !still) { helper(c, x, y, h, { arms: "hold", blink: 0.9, yawn: Math.sin(((clock - yawn.t) / 1.3) * Math.PI), sy: 1.04 }); continue; }
      // under half of them follow what happens; the others mind their own business
      const watching = scared || a.off < 0.45 || pointer, own = Math.floor(clock / 4 + a.off * 9) * 5 + i, look = scared ? gaze(a, 200 * L.s, L.py) : watching ? gaze(a, eye.x, eye.y) : [4, 3, 5, 7, 4, 1, 6][own % 7];
      const bl = !still && (clock + a.off * 5) % 5 < 0.2 ? 9 : 0;
      stamp(c, v, a, x, y, look + bl);
      if (a.box > 0.02) { const bw = (S.box.width / D) * a.box * k, bh = (S.box.height / D) * a.box * k; c.drawImage(S.box, x - bw / 2, y - h * 0.98 - bh, bw, bh); }
      if (scared) { c.fillStyle = "#FFFDFB"; c.beginPath(); c.ellipse(x + h * 0.34, y - h * 0.94, h * 0.05, h * 0.085, 0, 0, 7); c.fill(); }
      if (notesAt && m.note) { const u = clamp((clock - notesAt - ((a.hx - L.fx) / L.fw) * 0.6) * 5), up = clamp((clock - notesAt - 1.1 - a.off * 0.25) / 0.9), nw = (S.note.width / D) * u, nh = (S.note.height / D) * u; if (u > 0.02 && up < 1) { c.save(); c.translate(x + h * 0.3, y - h * 0.5 - Math.sin(up * 2.6) * h * 1.5 + up * up * h * 0.9); c.rotate(up * (i % 2 ? 5 : -5)); c.globalAlpha = 1 - Math.max(0, up - 0.7) * 3.3; c.drawImage(S.note, -nw / 2, -nh / 2, nw, nh); c.restore(); } }
    }
  }
  const packOn = (c: C, x: number, y: number, b: number) => { const w = (S.pack.width / D) * b, h = (S.pack.height / D) * b; c.drawImage(S.pack, x - w / 2, y - h, w, h); };
  const small = (c: C, v: View, a: Agent) => {
    if (a.fresh) { stamp(c, v, a, a.x, a.y, 4); if (a.box > 0.05) parcel(c, a.x, a.y - a.h * 0.98, a.h * 1.3 * a.box); return; }
    if (a.mode === "tug") { const j = still ? 4 : Math.round((Math.sin(clock * 11 + a.i) + 1) * 3.5), b = !still && (clock + a.off * 4) % 4 < 0.1 ? 1 : 0; const f = L.wide ? 1 : a.face || 1; if (f < 0) { c.save(); c.translate(a.x * 2, 0); c.scale(-1, 1); } c.drawImage(S.tug, j * S.tw, b * S.th, S.tw, S.th, a.x - S.tw / 2 / D, a.y - S.th / D + 3, S.tw / D, S.th / D); if (f < 0) c.restore(); if (a.box > 0.05) packOn(c, a.x + a.h * 0.3 * f, a.y - a.h * 0.93, a.box); return; }
    if (a.mode === "sit" || a.mode === "heap") { helper(c, a.x, a.y, a.h, { sit: true, arms: a.mode === "sit" ? "slump" : a.i % 3 ? "down" : "hold", lx: a.mode === "sit" ? -0.5 : (a.i % 3) - 1, ly: a.mode === "sit" ? 0.8 : -0.2, blink: !still && (clock + a.off * 4) % 4 < 0.1 ? 1 : 0, lean: a.mode === "heap" ? ((a.i % 5) - 2) * 0.12 : 0 }); if (a.box > 0.05) packOn(c, a.x, a.y - a.h * 0.72, a.box * 0.9); return; }
    c.save(); if (a.spin) { c.translate(a.x, a.y - a.h / 2); c.rotate(a.spin); c.translate(-a.x, -a.y + a.h / 2); }
    if (a.h > L.ask * 1.25) helper(c, a.x, a.y, a.h, { run: a.run, face: a.face, lx: a.face, lean: a.face * 0.12, arms: a.box > 0.1 ? "hold" : "down" });
    else { const j = Math.floor(((a.run / (Math.PI * 2)) % 1) * 8), r = (a.face > 0 ? 1 : 0) + (a.spin || a.box > 0.1 ? 2 : 0), z = a.h / L.ask / D; c.drawImage(S.dash, j * S.tw, r * S.th, S.tw, S.th, a.x - (S.tw / 2) * z, a.y - S.th * z + 3 * z, S.tw * z, S.th * z); }
    if (a.box > 0.05) packOn(c, a.x, a.y - a.h, (a.box * a.h) / L.ask); c.restore();
  };
  function drawHero(c: C) {
    const h = hero!; const to = h.look === "her" ? { x: 200 * L.s + L.px, y: L.py + 100 * L.s } : h.look === "you" ? { x: h.x, y: h.y - h.h * 0.6 } : h.look === "note" ? { x: h.x + Math.sin(clock * 7) * 40, y: h.y + 30 } : h.look === "no" ? { x: h.x + Math.sin(clock * 13) * 400, y: h.y - h.h * 0.6 } : { x: W * 2, y: h.y - h.h * 0.6 };
    const dx = to.x - h.x, dy = to.y - (h.y - h.h * 0.66), m = Math.max(h.h * 0.7, Math.hypot(dx, dy)), hop = h.joy ? Math.abs(Math.sin((clock - h.joy) * 11)) * h.h * 0.2 : 0;
    helper(c, h.x, h.y - hop, h.h, { big: true, t: still ? 0 : clock, run: h.moving ? h.run : null, arms: h.arms === "pull" && !L.wide ? "reach" : h.arms, lean: h.arms === "pull" ? (L.wide ? 0.24 : 0.1) + (still ? 0 : Math.sin(clock * 13) * (L.wide ? 0.09 : 0.05)) : h.lean, face: h.arms === "pull" ? 1 : h.face, lx: dx / m, ly: dy / m, sx: h.sx, sy: h.sy, mood: h.mood, blink: !still && clock % 2.9 < 0.11 ? 1 : 0, sit: h.sit });
    if (h.box !== null) { const p = priced(h.box), w = (p.width / D) * (h.h / L.hh), hh = (p.height / D) * (h.h / L.hh), y = h.y - hop - h.h - (h.moving ? Math.abs(Math.sin(h.run)) * h.h * 0.06 : 0); c.drawImage(p, h.x - w / 2, y - (hh * 1.08) / 1.1, w, hh); }
    if (h.paper) paper(c, h.x + (h.arms === "read" ? 0 : h.h * 0.36 * h.face), h.y - h.h * (h.arms === "read" ? 0.3 : 1.06), h.h * 0.42, h.arms === "read" ? 0.05 : 0.2);
  }
  function draw() {
    const [sx, sy] = shoulderAt(her), sh: Pt = [sx * L.s + L.px, sy * L.s + L.py], hung = attached();
    const wave = clamp(vel / 50, -20, 20) + (hung && !still ? Math.sin(clock * 11) * 1.6 : 0), held = L.wide ? len : Math.min(len, 60 * L.s);
    pts = sleevePoints(sh, [L.cuff[0] + held, L.cuff[1] + (len < 0 ? -len * 0.3 : 0)], L.cuff, L.s, wave, clock);
    if (held < len) { const w = pts[pts.length - 1][2] * 0.86; for (let d = held + 6; d <= len; d += 6) { const q = along(d); pts.push([q[0], q[1] + Math.sin(d / 30 - clock * 9) * wave * 0.3, w]); } }
    const lk = loose ? looseNow() : null, lpts = lk ? limpPoints(lk[0], lk[1], L.s) : null, look = { hand: hung === 0 && len < 200 * L.s, strain, sewn };
    // everybody who isn't standing in the crowd, back row first
    const back: Agent[] = [], front: Agent[] = [], flying: Agent[] = [];
    for (const a of A) { if (a.mode === "tug") (L.wide && line.indexOf(a.i) % 2 ? back : front).push(a); else if (a.mode === "heap" || a.mode === "sit") front.push(a); else if (a.mode === "go" || a.fresh) flying.push(a); }
    if (torn || !L.wide) front.sort((a, b) => a.y - b.y);
    const armPart = (c: C) => { if (torn) bareArm(c, pts, L.s); else sleeve(c, pts, L.s, look); };
    const scene = (v: View, parts: { back?: boolean; her?: boolean }) => {
      const c = v.c; begin(v); v.blank = false;
      const inside = (a: { x: number; y: number; h: number }) => a.x + a.h * 1.2 > v.x && a.x - a.h * 1.2 < v.x + v.w && a.y + a.h * 0.4 > v.y && a.y - a.h * 2.2 < v.y + v.h;
      if (parts.back) for (const a of back) if (inside(a)) small(c, v, a);
      if (parts.her) {
        c.save(); c.translate(L.px, L.py); c.scale(L.s, L.s); person(c, her, !L.wide);
        for (let j = 0; j < kept; j++) parcel(c, (L.wide ? [250, 340, 295, 160, 205, 250] : [96, 160, 128, 224, 192, 160])[j % 6], (L.wide ? [654, 654, 598, 654, 598, 542] : [664, 664, 612, 664, 612, 560])[j % 6], L.wide ? 66 : 60); // the ones the visitor said yes to
        c.restore();
      }
      if (v !== sky) armPart(c);
      if (lpts) sleeve(c, lpts, L.s, { ragged: true });
      if (arm && v === bandV) stranger(c, arm.x, L.gy - 92 * L.s, L.s, W, arm.note);
      for (const a of front) if (inside(a)) small(c, v, a);
      for (const a of flying) if (inside(a)) small(c, v, a);
      if (scraps && v === bandV) for (const d of [-1, 1]) { const u = clock - scraps.t; paper(c, scraps.x + d * u * 90 * L.s, Math.min(L.gy - 6 * L.s, scraps.y - u * 120 * L.s + u * u * 420 * L.s), 78 * L.s, d * Math.min(1.4, u * 2.4), d); }
    };
    const q = (n: number) => n.toFixed(2);
    // her: repaint only when she, the arm, or somebody passing in front of her has moved
    const near = flying.some((a) => a.x - a.h < herV.w && a.y > herV.y) || (loose && (loose.back || clock - loose.t < 0.6));
    const sig = Object.values(her).map(q).join() + q(len) + torn + q(strain) + sewn + kept + (hung ? Math.floor(clock * 30) : "") + (near ? (L.wide ? Math.floor(clock * 30) : clock) : "");
    // when a whole crowd is on the move, she with her sleeve and the sky above take turns
    const mass = !still && flying.length > 6; turn = 1 - turn;
    // On a big screen she moves 30 times a second while her sleeve hangs still, and so do the ones pulling: half the paint, same picture.
    const half = Math.floor(clock * 30), slow30 = L.wide && !still && half === halfAt, quiet = hung === 0 && Math.abs(vel) < 2 && !loose, pulling = hung > 8 && !flying.length && !hero?.moving; halfAt = half;
    if (sig !== herV.sig && !(mass && turn) && !(slow30 && quiet)) { herV.sig = sig; scene(herV, { back: true, her: true }); }
    const busy = back.length + front.length + flying.length > 0 || arm || loose || scraps || Math.abs(vel) > 1 || len > 1;
    if ((busy || !bandV.blank || !bandV.sig) && !(mass && turn) && !(slow30 && pulling)) { scene(bandV, { back: true }); bandV.blank = !busy; bandV.sig = "drawn"; }
    const above = flying.some((a) => a.y - a.h * 2 < sky.y + sky.h && a.y > sky.y) || hover !== null;
    if ((above || !sky.blank) && !(mass && !turn)) {
      if (above) scene(sky, { back: L.wide }); else begin(sky); sky.blank = !above;
      if (hover !== null && A[hover]?.mode === "home") { const a = A[hover], z = dragging && !L.wide ? L.fh * 4 : L.fh * (L.wide ? 2 : 2.6), y = Math.max(sky.y + z * 1.12, dragging && !L.wide ? a.y - 26 : a.y + 3); helper(sky.c, a.x, y, z, { big: true, t: still ? 0 : clock, arms: "up", mood: 1, ly: -0.1 }); if (a.box > 0.5) parcel(sky.c, a.x, y - z, z * 0.72); }
    }
    if (hero) {
      heroV.x = Math.round(hero.x - heroV.w / 2); heroV.y = Math.round(hero.y - heroV.h + L.hh * 0.16); begin(heroV); drawHero(heroV.c); heroV.blank = false; heroV.cv.style.transform = `translate(${heroV.x}px,${heroV.y}px)`;
    } else if (!heroV.blank) { begin(heroV); heroV.blank = true; }
    // the crowd: a few times a second it may blink and look round
    if (!still && !flying.length && !focus && clock - crowdTick > (clock - yawn.t < 1.5 ? 0.15 : 0.25)) { crowdTick = clock; crowdDirty = true; }
    if (crowdDirty && !(mass && !turn) && (still || !drawnAt || clock - drawnAt > (flying.length || (nerves && !notesAt) ? 0.11 : notesAt ? 0.03 : 0.1))) { crowdDirty = false; for (const a of A) a.fresh = false; drawnAt = clock || 0.001; drawCrowd(); }
  }
  /** A slow screen gets fewer pixels. */
  function late(gap: number) { if (!slow && D > 1.5 && (lag = lag * 0.95 + (gap > 26 ? 0.05 : 0)) > 0.6) { slow = true; layout(); } }

  return {
    setCast(m: Member[], prices: Box[] = []) {
      boxes = prices;
      members = m; hero = null; line = []; len = vel = 0; torn = 0; loose = null; yes.clear(); no.clear(); feet = []; kept = 0; hover = null;
      A = m.map((_, i) => ({ i, mode: "home", next: "home", x: 0, y: 0, h: 0, hx: 0, hy: 0, box: 0, run: 0, face: 1, spin: 0, off: rnd(), t0: 0, d: 0, x0: 0, y0: 0, h0: 0, arc: 0, sx: 0, fresh: false, size: SIZES[Math.floor(rnd() * 3)] })); layout();
    },
    layout, step, draw, place, late, pull, bring, away, go, rip, mend, goal, yes, no,
    set fullest(n: number) { if (n !== fullest) { fullest = n; if (W) layout(); } },
    here: (d = 0.7, e: keyof typeof ease = "io") => go(L.tx, L.gy, L.hh, d, e),
    run: (x: number, d: number, e: keyof typeof ease = "io", slide = false) => go(x, L.gy, L.hh, d, e, slide),
    pop(k: "said" | "says", calm = false) { pop[k] = still || calm ? 1 : 0; place(); },
    gifts(on: boolean) { giftsOut = on; crowdDirty = true; }, notes(on: boolean) { notesAt = on ? clock || 0.001 : 0; crowdDirty = true; },
    keep(n: number) { if (!!n !== !!kept) { kept = n; layout(); } kept = n; },
    strain(v: number) { strain = v; },
    stranger(on: boolean, note = true) { if (on) arm = arm ? { ...arm, to: W - 250 * L.s, note } : { x: W + 80 * L.s, to: W - 250 * L.s, note }; else if (arm) arm = { ...arm, to: W + 160 * L.s, note }; },
    dropStranger() { arm = null; },
    tear(on: boolean) { scraps = on && hero ? { x: hero.x, y: hero.y - hero.h * 0.6, t: clock } : null; },
    calm() { Object.assign(goal, { sip: 0, shock: 0, nod: 0, annoy: 0, hide: 0, peek: 0 }); curious = false; strain = 0; },
    /** These may not go at all: they sit in front, on the right. */
    sitOut(list: number[]) { for (const i of feet) if (!list.includes(i)) travel(A[i], "home", 0.5); list.filter((i) => !feet.includes(i)).forEach((i) => { line = line.filter((k) => k !== i); travel(A[i], "sit", 0.7); }); feet = [...list]; feet.forEach((i, j) => { A[i].sx = W - (j + 0.8) * L.ask * 1.35; if (A[i].mode === "sit") A[i].x = A[i].sx; }); },
    /** One is picked up: everybody else steps back. */
    focus(on: "film" | "case" | null) { focus = on !== null; if (on) els.root.dataset.focus = on; else delete els.root.dataset.focus; crowdDirty = true; },
    /** Something is going on in front: they hop to see it. */
    curious(on: boolean) { curious = on; crowdDirty = true; },
    /** These notice that they will have to ask. */
    nerves(list: number[] | null) { nerves = list?.length ? new Set(list) : null; crowdDirty = true; },
    stand() { for (const i of feet) if (A[i].mode === "sit" || (A[i].mode === "go" && A[i].next === "sit")) travel(A[i], "home", 0.6); feet = []; },
    point(p: { x: number; y: number } | null, drag = false) {
      pointer = p; dragging = drag; const was = hover; hover = null;
      if (p) { let m = (L.wide ? 34 : 40) ** 2; for (const a of A) if (a.mode === "home") { const d = (a.x - p.x) ** 2 + ((a.y - a.h * 0.5 - p.y) * 1.2) ** 2; if (d < m) { m = d; hover = a.i; } } }
      if (was !== hover) crowdDirty = true; return hover;
    },
    hoverOn(i: number | null) { hover = i; pointer = i === null ? null : { x: A[i].hx, y: A[i].hy }; crowdDirty = true; },
    neighbour(i: number, dx: number, dy: number) { const c = cellOf[i]; let x = (c % cols) + dx, y = Math.floor(c / cols) + dy; for (let k = 0; k < 400; k++) { x = (x + cols) % cols; y = (y + rows) % rows; const j = cellAt[x + y * cols]; if (j >= 0) return j; x += dx; y += dy; } return i; },
    clear() { hero = null; arm = null; scraps = null; },
    spot: (i: number) => ({ x: A[i].hx, y: A[i].hy - L.fh / 2 }),
    root: els.root,
    get clock() { return clock; }, get hero() { return hero; }, get line() { return line; }, get torn() { return torn > 0; }, get len() { return len; }, get W() { return W; }, get L() { return L; }, get hover() { return hover; }, get size() { return A.length; },
    attached, busy: () => A.some((a) => a.mode === "go"), still,
  };
}
