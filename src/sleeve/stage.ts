// The picture and everything that moves in it. It knows nothing about the recordings: it gets a crowd,
// and is told who hangs on the sleeve. Four canvases, because painting pixels is the expensive part:
// the crowd is drawn when it changes, the sky above it only while somebody crosses it, and her and the
// strip in front only while something there moves.
import { bareArm, clamp, CUFF, helper, lerp, limpPoints, paper, parcel, person, seat, SHADE, shoulderAt, sleeve, sleevePoints, stranger, type Arms, type C, type Her, type Pt } from "./draw.ts";

export interface Member { gift: boolean; note: boolean }
export interface Els { root: HTMLElement; crowd: HTMLCanvasElement; seat: HTMLCanvasElement; sky: HTMLCanvasElement; her: HTMLCanvasElement; band: HTMLCanvasElement; said: HTMLElement; says: HTMLElement; field: HTMLElement; hud: HTMLElement }

type Mode = "home" | "go" | "tug" | "hero" | "heap" | "sit";
interface Agent { i: number; mode: Mode; next: Mode; x: number; y: number; h: number; hx: number; hy: number; box: number; run: number; face: number; spin: number; off: number; t0: number; d: number; x0: number; y0: number; h0: number; arc: number; sx: number; fresh: boolean }
interface Tween { x0: number; y0: number; h0: number; x: number; y: number; h: number; t: number; d: number; e: (t: number) => number; slide?: boolean }
export interface Hero { i: number; x: number; y: number; h: number; run: number; arms: Arms; look: "her" | "you" | "away" | "note" | "no"; lean: number; tilt?: number; face: number; sx: number; sy: number; mood: number; box: string | null; paper: boolean; joy: number; moving: boolean; tw: Tween | null; sit: boolean }
interface View { cv: HTMLCanvasElement; c: CanvasRenderingContext2D; x: number; y: number; w: number; h: number; blank: boolean; sig: string }

const ease = { io: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2), out: (t: number) => 1 - (1 - t) ** 3, in: (t: number) => t * t };
export type Stage = ReturnType<typeof createStage>;

export function createStage(els: Els, still: boolean) {
  let W = 0, H = 0, D = 1, slow = false, lag = 0, clock = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const view = (cv: HTMLCanvasElement): View => ({ cv, c: cv.getContext("2d")!, x: 0, y: 0, w: 0, h: 0, blank: true, sig: "" });
  const crowdV = view(els.crowd), sky = view(els.sky), seatV = view(els.seat), herV = view(els.her), bandV = view(els.band);
  let members: Member[] = [], A: Agent[] = [], cols = 21, rows = 9, cellAt: number[] = [], cellOf: number[] = [];
  let line: number[] = [], len = 0, vel = 0, hero: Hero | null = null, giftsOut = false, notesAt = 0, crowdDirty = true, crowdTick = 0;
  let torn = 0, sewn = false, strain = 0, loose: { a: Pt; b: Pt; t: number; back: boolean; a0: Pt; b0: Pt } | null = null, reach = 0, reachNow = 0, withKey = false;
  let arm: { x: number; to: number; note: boolean } | null = null, scraps: { x: number; y: number; t: number } | null = null, pointer: { x: number; y: number } | null = null, hover: number | null = null, dragging = false;
  let feet: number[] = [], kept = 0, drawnAt = 0, turn = 0;
  const yes = new Set<number>(), no = new Set<number>();
  const her: Her = { lean: 0, annoy: 0, lx: 0.6, ly: 0.2, sip: 0, slosh: 0, blink: 0, shock: 0, nod: 0, hide: 0 };
  const goal = { sip: 0, shock: 0, nod: 0, annoy: 0, hide: 0 };
  let L = { s: 1, wide: true, px: 0, py: 0, k: 20, hh: 172, gy: 0, ask: 42, row: 34, fx: 0, fw: 0, fy: 0, fb: 0, fh: 35, saidX: 0, saidY: 0, saidW: 0, sayX: 0, sayB: 0, sayW: 0, tx: 0, cuff: [0, 0] as Pt };

  // ---- places ------------------------------------------------------------------------------------------
  function layout() {
    W = els.root.clientWidth; H = els.root.clientHeight; D = Math.min(slow ? 1.5 : 2, devicePixelRatio || 1); if (W < 900) D = Math.min(1.5, D);
    const wide = W >= 900 || W > H * 1.15, n = Math.max(1, members.length);
    if (wide) {
      const s = Math.min(W / 1440, H / 840, 1.5), x = 580 * s;
      L = { s, wide, px: -12 * s, py: H - 640 * s, k: 0, hh: 172 * s, gy: H - 212 * s, ask: 44 * s, row: 34 * s, fx: x, fw: W - x - 44 * s, fy: H - 604 * s, fb: H - 352 * s, fh: 0, saidX: 356 * s, saidY: H - 680 * s, saidW: Math.min(W - 420 * s, 860 * s), sayX: 640 * s, sayB: H - 200 * s, sayW: Math.min(560 * s, W - 660 * s), tx: 0, cuff: [0, 0] };
    } else {
      const top = (els.root.querySelector("h1")?.offsetHeight ?? 74) + 18, s = clamp(Math.min((H - els.hud.offsetHeight - 138 - top) / 870, W / 900), 0.3, 0.8), f = top + 640 * s;
      L = { s, wide, px: -118 * s, py: top, k: 0, hh: 200 * s, gy: f + 6, ask: 50 * s, row: 34 * s, fx: W * 0.035, fw: W * 0.93, fy: f + 38, fb: H - els.hud.offsetHeight - 60, fh: 0, saidX: 254 * s, saidY: top + 118 * s, saidW: W - 254 * s - 44 * s - 10, sayX: 0, sayB: f + 10, sayW: 0, tx: 0, cuff: [0, 0] };
    }
    L.cuff = [CUFF[0] * L.s + L.px, CUFF[1] * L.s + L.py];
    L.tx = L.cuff[0] + (wide ? 58 : 66) * L.s;
    if (!wide) { L.sayX = L.tx + 116 * L.s; L.sayW = W - L.sayX - 8; }
    // the crowd: as many columns as make its cells roomy
    if (L.fb < L.fy + 30) L.fb = L.fy + 30; const h = L.fb - L.fy; cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * L.fw) / Math.max(40, h) * (wide ? 0.76 : 0.58))))); if (n <= (wide ? 12 : 6)) cols = n; rows = Math.ceil(n / cols);
    const cw = L.fw / cols, ch = rows > 1 ? h / (rows - 1) : Math.max(50, h); L.fh = Math.min(cw * 0.92, ch * (wide ? 1.04 : 1.62), 74 * L.s + 10);
    const lift = rows > 1 ? 0 : h / 2;
    places();
    for (const a of A) {
      const q = ((a.i * 7919) % 97) / 97 - 0.5, z = ((a.i * 104729) % 89) / 89 - 0.5, col = cellOf[a.i] % cols, r = Math.floor(cellOf[a.i] / cols);
      a.hx = L.fx + (col + 0.5 + q * 0.3 + (cols > 4 ? (r % 2 ? 0.24 : -0.24) : 0)) * cw; a.hy = L.fy + r * ch + z * 0.22 * Math.min(ch, L.fh) + lift;
      if (a.mode === "home") { a.x = a.hx; a.y = a.hy; a.h = L.fh; }
    }
    const most = Math.max(1, fullest); L.k = Math.min((wide ? 20.6 : 60) * L.s, (W - L.cuff[0] - (wide ? 60 * L.s : 12)) / (most + 0.6)); if (most < 12) L.k = Math.min((W - L.cuff[0]) / (most + 1.5), 120 * L.s), (L.ask = 76 * L.s), (L.row = 44 * L.s);
    const fit = (v: View, x: number, y: number, w: number, hh: number) => {
      x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y)); w = Math.min(W - x, Math.ceil(w)); hh = Math.min(H - y, Math.ceil(hh));
      Object.assign(v, { x, y, w, h: hh, blank: true, sig: "" }); v.cv.width = Math.max(1, Math.round(w * D)); v.cv.height = Math.max(1, Math.round(hh * D));
      Object.assign(v.cv.style, { left: x + "px", top: y + "px", width: w + "px", height: hh + "px" });
    };
    const split = L.cuff[0] + 8 * L.s;
    fit(crowdV, L.fx - cw * 0.6, L.fy - L.fh * 2.3, L.fw + cw * 1.2, L.fb - L.fy + L.fh * 2.6);
    fit(seatV, 0, L.py + 170 * L.s, split, 480 * L.s); begin(seatV); seatV.c.translate(L.px, L.py); seatV.c.scale(L.s, L.s); seat(seatV.c);
    if (wide) { fit(herV, 0, L.py - 46 * L.s, split, (kept ? 710 : 580) * L.s); fit(bandV, split, L.cuff[1] - 156 * L.s, W, L.gy - L.cuff[1] + 184 * L.s); fit(sky, split, L.fy - 130 * L.s, W, bandV.y - (L.fy - 130 * L.s)); }
    else { fit(herV, 0, L.py - 40 * L.s, split, 690 * L.s); fit(bandV, split, L.cuff[1] - 120 * L.s, W, L.gy - L.cuff[1] + 144 * L.s); fit(sky, 0, bandV.y + bandV.h, W, L.fb + 16 - bandV.y - bandV.h); }
    const F = els.field.style; F.left = L.fx - 6 + "px"; F.top = L.fy - L.fh - 8 + "px"; F.width = L.fw + 12 + "px"; F.height = L.fb - L.fy + L.fh + 18 + "px";
    els.root.style.setProperty("--s", String(wide ? Math.max(0.72, L.s) : 0.74)); els.root.dataset.wide = String(wide);
    els.said.style.maxWidth = L.saidW + "px";
    if (hero) { hero.tw = null; hero.x = L.tx; hero.y = L.gy; hero.h = L.hh; }
    sprites(); crowdDirty = true; drawnAt = 0; place();
  }
  /** Mixed seats; the yellow ones well apart, so six read as six. */
  function places() {
    const n = cols * rows, N = A.length, gifts = A.filter((a) => members[a.i].gift), spread = gifts.map((_, k) => Math.floor([0.25, 0.7, 0.09, 0.91, 0.47, 0.36][k % 6] * N)).map((c, k, all) => (all.indexOf(c) === k ? c : -1));
    const free = Array.from({ length: Math.min(n, N) }, (_, x) => x).filter((x) => !spread.includes(x)); let s = 11;
    for (let i = free.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [free[i], free[j]] = [free[j], free[i]]; }
    cellOf = []; cellAt = Array(n).fill(-1); let g = 0;
    for (const a of A) { let c = members[a.i].gift && g < spread.length ? spread[g++] : -1; if (c < 0) c = free.pop() ?? a.i; cellOf[a.i] = c; cellAt[c] = a.i; }
  }
  let S: { o: OffscreenCanvas; cw: number; ch: number; tug: OffscreenCanvas; dash: OffscreenCanvas; tw: number; th: number; box: OffscreenCanvas; pack: OffscreenCanvas; note: OffscreenCanvas };
  function sprites() {
    const h = L.fh * D, cw = Math.ceil(h * 1.1), ch = Math.ceil(h * 1.35), o = new OffscreenCanvas(cw * 18, ch * 2), k = o.getContext("2d")!;
    for (let j = 0; j < 18; j++) for (const up of [0, 1]) helper(k, cw * (j + 0.5), ch * (up + 1) - 2 * D, h, { lx: ((j % 9) % 3) - 1, ly: Math.floor((j % 9) / 3) - 1, blink: j > 8 ? 1 : 0, arms: up ? "hold" : "down" });
    const u = L.ask * D, tw = Math.ceil(u * 1.7), th = Math.ceil(u * 1.3), tug = new OffscreenCanvas(tw * 8, th * 2), kt = tug.getContext("2d")!, dash = new OffscreenCanvas(tw * 8, th * 4), kd = dash.getContext("2d")!;
    for (let j = 0; j < 8; j++) {
      for (const b of [0, 1]) helper(kt, tw * (j + 0.5), th * (b + 1) - 3 * D, u, { arms: "pull", lean: 0.23 + (j / 7) * 0.18, lx: -1, ly: -0.1, blink: b });
      for (let v = 0; v < 4; v++) { const f = v % 2 ? 1 : -1; helper(kd, tw * (j + 0.5), th * (v + 1) - 3 * D, u, { run: (j / 8) * Math.PI * 2, face: f, lx: f, lean: f * 0.12, arms: v > 1 ? "hold" : "down" }); }
    }
    const small = (f: (k: C, x: number, y: number, s: number) => void, s: number) => { const q = new OffscreenCanvas(Math.max(1, Math.ceil(s * 1.3)), Math.max(1, Math.ceil(s * 1.4))); f(q.getContext("2d")!, q.width / 2, q.height, s); return q; };
    const pack = small((k, x, y, s) => parcel(k, x, y - 1, s), L.ask * 0.8 * D);
    S = { o, pack, cw, ch, tug, dash, tw, th, box: small((k, x, y, s) => parcel(k, x, y - 1, s), L.fh * 1.35 * D), note: small((k, x, y, s) => paper(k, x, y / 2, s, 0.12), L.fh * 0.8 * D) };
  }
  /** Bubbles sit beside whoever is speaking. */
  const pop = { said: 1, says: 1 }; const at = { said: [0, 0], says: [0, 0] };
  function place() {
    const a = els.said, b = els.says;
    if (!a.hidden) at.said = [L.saidX, Math.max(L.wide ? L.saidY - a.offsetHeight / 2 : L.py - 6, L.saidY - a.offsetHeight / 2)];
    const under = !L.wide && b.classList.contains("case");
    b.style.maxWidth = (under ? W - 24 : L.sayW) + "px";
    if (under) at.says = [12, L.gy + 20];
    else if (!b.hidden) at.says = [Math.min(W - b.offsetWidth - 8, hero ? L.sayX + (hero.tw?.x ?? hero.x) - L.tx : L.sayX), Math.min(L.sayB - b.offsetHeight, L.gy - L.hh * 0.56 - b.offsetHeight / 2)];
    // a long request on a small screen must not sit on the reply
    if (!L.wide && !under && !a.hidden && !b.hidden) at.says[1] = Math.max(at.says[1], Math.min(at.said[1] + a.offsetHeight + 8, L.sayB - b.offsetHeight));
    bubbles();
  }
  function bubbles() {
    for (const k of ["said", "says"] as const) {
      const el = els[k]; if (el.hidden) continue; const p = pop[k], q = p >= 1 || still ? 1 : 1 + Math.pow(2, -9 * p) * Math.sin((p * 8 - 0.75) * 2.09) * 0.5;
      el.style.transform = `translate(${(at[k][0] + (k === "said" ? her.lean * (L.wide ? 60 : 118) * L.s : 0)).toFixed(1)}px,${at[k][1].toFixed(1)}px) scale(${Math.max(0.02, q).toFixed(3)})`;
    }
  }

  // ---- moving ------------------------------------------------------------------------------------------
  let fullest = 43;
  function travel(a: Agent, next: Mode, d: number, arc = 0, delay = 0) { if (a.mode === "home" || next === "home") crowdDirty = true; Object.assign(a, { mode: "go", next, x0: a.x, y0: a.y, h0: a.h, t0: clock + delay, d: still ? 0 : d, arc, spin: 0 }); }
  function tugSpot(a: Agent) {
    const n = line.length, j = line.indexOf(a.i), back = j % 2, x = L.cuff[0] + len * ((j + 0.5) / Math.max(1, n)) + L.ask * 0.55;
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
  const heapSpot = (a: Agent) => { const u = ((a.i * 7919) % 101) / 101, v = ((a.i * 104729) % 97) / 97, l = L.wide ? L.cuff[0] + 380 * L.s : L.cuff[0] + 40 * L.s; return { x: l + u * (W - l - 40 * L.s), y: L.gy - v * (L.wide ? 74 : 110) * L.s, h: L.ask }; };
  /** Something gives: the sleeve comes off at the shoulder and they all sit down with it. */
  function rip() {
    if (torn) return; torn = 1; sewn = true; strain = 0; const sh = pts[0] ?? [0, 0, 0], y = L.gy - 20 * L.s, l = L.wide ? L.cuff[0] + 440 * L.s : L.cuff[0] + 60 * L.s;
    loose = { a0: [sh[0], sh[1]], b0: [L.cuff[0] + len, L.cuff[1]], a: [l, y], b: [Math.min(W - 50 * L.s, l + 330 * L.s), y], t: clock, back: false }; len = 0; vel = 0; goal.shock = 1; her.shock = 1;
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
    if (sit) { line = line.filter((i) => i !== a.i); a.sx = L.tx + (L.wide ? 330 + feet.length * 62 : 40 + feet.length * 44) * L.s; feet.push(a.i); travel(a, "sit", d); return; }
    if (line.includes(a.i) && !leave) travel(a, torn ? "heap" : "tug", d); else { line = line.filter((i) => i !== a.i); travel(a, "home", d); }
  }
  function go(x: number, y: number, h: number, d: number, e: keyof typeof ease = "io", slide = false) { if (hero) hero.tw = { x0: hero.x, y0: hero.y, h0: hero.h, x, y, h, t: clock, d: still ? 0.001 : d, e: ease[e], slide }; return d; }

  function step(dt: number) {
    clock += dt;
    for (const a of A) {
      if (a.mode === "go") {
        const u = a.d ? clamp((clock - a.t0) / a.d) : 1; if (clock < a.t0) continue;
        const e = ease.io(u), to = a.next === "tug" ? tugSpot(a) : a.next === "heap" ? heapSpot(a) : a.next === "sit" ? { x: a.sx, y: L.gy, h: L.ask * 1.15 } : { x: a.hx, y: a.hy, h: L.fh };
        a.face = to.x < a.x0 ? -1 : 1; a.run += dt * 24; a.x = lerp(a.x0, to.x, e); a.y = lerp(a.y0, to.y, e) - Math.sin(Math.PI * u) * a.arc; a.h = lerp(a.h0, to.h, e); a.spin = a.arc ? u * Math.PI * 2 * (a.i % 2 ? 1 : -1) : 0;
        if (u >= 1) { a.mode = a.next; a.spin = 0; if (a.mode === "tug") vel += 26 * L.s; if (a.mode === "home") { crowdDirty = true; a.fresh = true; } }
      } else if (a.mode === "tug") { const to = tugSpot(a), q = 1 - Math.exp(-dt * 16); a.x = lerp(a.x, to.x, q); a.y = lerp(a.y, to.y, q); a.h = to.h; }
      else if (a.mode === "heap") { const to = heapSpot(a); a.x = to.x; a.y = to.y; }
      const want = members[a.i].gift && giftsOut && !no.has(a.i) && (!yes.has(a.i) || a.mode === "home") && a.mode !== "hero" ? 1 : 0;
      if (a.box !== want) { a.box = still ? want : clamp(a.box + (want ? dt * 5 : -dt * 7)); if (a.mode === "home") crowdDirty = true; }
    }
    if (notesAt && clock - notesAt < 1.4) crowdDirty = true;
    // the sleeve: exactly one notch longer for every helper hanging on it
    reachNow = lerp(reachNow, reach, 1 - Math.exp(-dt * 7));
    const n = torn ? 0 : attached(), want = n * L.k + (hero?.arms === "pull" && !torn ? Math.max(0, Math.sin(clock * 13)) * 9 * L.s : 0) + reachNow * L.s;
    if (still) { len = want; vel = 0; } else if (dt > 0) {
      const up = want > len; let m = Math.ceil(dt / 0.008); const h = dt / m; while (m--) { vel += ((want - len) * (up ? 110 : 260) - vel * (up ? 16 : 13)) * h; len += vel * h; }
      if (len < -26 * L.s) { len = -26 * L.s; vel = Math.abs(vel) * 0.3; }
    }
    if (loose && !loose.back && clock - loose.t > 1) goal.shock = 0;
    if (loose?.back && clock - loose.t > 0.5) { loose = null; torn = 0; vel = 60 * L.s; }
    const q = 1 - Math.exp(-dt * (still ? 1e3 : 7)), full = clamp(len / (L.k * Math.max(12, fullest)));
    her.lean = lerp(her.lean, torn ? 0 : n ? full * (L.wide ? 1 : 0.5) : 0, q); her.annoy = lerp(her.annoy, Math.max(goal.annoy, Math.min(1, line.length / 20)), q); her.slosh = lerp(her.slosh, clamp(vel / (900 * L.s), -1, 1), 0.5);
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
  function drawCrowd() {
    const v = crowdV, c = v.c; begin(v); c.fillStyle = SHADE;
    for (const a of A) { c.beginPath(); c.ellipse(a.hx, a.hy, L.fh * 0.3, L.fh * 0.085, 0, 0, 7); c.fill(); }
    const eye = pointer ?? (hero ? { x: hero.x, y: hero.y - hero.h / 2 } : { x: L.tx, y: L.cuff[1] });
    for (const cell of cellAt) {
      if (cell < 0) continue; const a = A[cell]; if (a.mode !== "home" || a.i === hover) continue;
      const bl = !still && (clock + a.off * 5) % 5 < 0.2 ? 9 : 0;
      c.drawImage(S.o, (gaze(a, eye.x, eye.y) + bl) * S.cw, a.box > 0.5 ? S.ch : 0, S.cw, S.ch, a.x - S.cw / 2 / D, a.y - S.ch / D + 2, S.cw / D, S.ch / D);
    }
    for (const a of A) if (a.mode === "home" && a.i !== hover) {
      if (a.box > 0.02) { const w = (S.box.width / D) * a.box, h = (S.box.height / D) * a.box; c.drawImage(S.box, a.x - w / 2, a.y - a.h * 0.98 - h, w, h); }
      if (notesAt && members[a.i].note) { const u = clamp((clock - notesAt - ((a.hx - L.fx) / L.fw) * 0.8) * 5), w = (S.note.width / D) * u, h = (S.note.height / D) * u; if (u > 0.02) c.drawImage(S.note, a.x + a.h * 0.1, a.y - h * 0.95, w, h); }
    }
  }
  const packOn = (c: C, x: number, y: number, b: number) => { const w = (S.pack.width / D) * b, h = (S.pack.height / D) * b; c.drawImage(S.pack, x - w / 2, y - h, w, h); };
  const small = (c: C, a: Agent) => {
    if (a.fresh) { c.drawImage(S.o, 4 * S.cw, a.box > 0.5 ? S.ch : 0, S.cw, S.ch, a.x - S.cw / 2 / D, a.y - S.ch / D + 2, S.cw / D, S.ch / D); if (a.box > 0.05) parcel(c, a.x, a.y - a.h * 0.98, a.h * 1.3 * a.box); return; }
    if (a.mode === "tug") { const j = still ? 4 : Math.round((Math.sin(clock * 11 + a.i) + 1) * 3.5), b = !still && (clock + a.off * 4) % 4 < 0.1 ? 1 : 0; c.drawImage(S.tug, j * S.tw, b * S.th, S.tw, S.th, a.x - S.tw / 2 / D, a.y - S.th / D + 3, S.tw / D, S.th / D); if (a.box > 0.05) packOn(c, a.x + a.h * 0.3, a.y - a.h * 0.93, a.box); return; }
    if (a.mode === "sit" || a.mode === "heap") { helper(c, a.x, a.y, a.h, { sit: true, arms: a.mode === "sit" ? "slump" : a.i % 3 ? "down" : "hold", lx: a.mode === "sit" ? -0.5 : (a.i % 3) - 1, ly: a.mode === "sit" ? 0.8 : -0.2, blink: !still && (clock + a.off * 4) % 4 < 0.1 ? 1 : 0, lean: a.mode === "heap" ? ((a.i % 5) - 2) * 0.12 : 0 }); if (a.box > 0.05) packOn(c, a.x, a.y - a.h * 0.72, a.box * 0.9); return; }
    c.save(); if (a.spin) { c.translate(a.x, a.y - a.h / 2); c.rotate(a.spin); c.translate(-a.x, -a.y + a.h / 2); }
    if (a.h > L.ask * 1.25) helper(c, a.x, a.y, a.h, { run: a.run, face: a.face, lx: a.face, lean: a.face * 0.12, arms: a.box > 0.1 ? "hold" : "down" });
    else { const j = Math.floor(((a.run / (Math.PI * 2)) % 1) * 8), r = (a.face > 0 ? 1 : 0) + (a.spin || a.box > 0.1 ? 2 : 0), z = a.h / L.ask / D; c.drawImage(S.dash, j * S.tw, r * S.th, S.tw, S.th, a.x - (S.tw / 2) * z, a.y - S.th * z + 3 * z, S.tw * z, S.th * z); }
    if (a.box > 0.05) packOn(c, a.x, a.y - a.h, (a.box * a.h) / L.ask); c.restore();
  };
  function drawHero(c: C) {
    const h = hero!; const to = h.look === "her" ? { x: 200 * L.s + L.px, y: L.py + 100 * L.s } : h.look === "you" ? { x: h.x, y: h.y - h.h * 0.6 } : h.look === "note" ? { x: h.x + Math.sin(clock * 7) * 40, y: h.y + 30 } : h.look === "no" ? { x: h.x + Math.sin(clock * 13) * 400, y: h.y - h.h * 0.6 } : { x: W * 2, y: h.y - h.h * 0.6 };
    const dx = to.x - h.x, dy = to.y - (h.y - h.h * 0.66), m = Math.max(h.h * 0.7, Math.hypot(dx, dy)), hop = h.joy ? Math.abs(Math.sin((clock - h.joy) * 11)) * h.h * 0.2 : 0;
    helper(c, h.x, h.y - hop, h.h, { big: true, t: still ? 0 : clock, run: h.moving ? h.run : null, arms: h.arms, lean: h.arms === "pull" ? 0.24 + (still ? 0 : Math.sin(clock * 13) * 0.09) : h.lean, face: h.arms === "pull" ? 1 : h.face, lx: dx / m, ly: dy / m, sx: h.sx, sy: h.sy, mood: h.mood, blink: !still && clock % 2.9 < 0.11 ? 1 : 0, sit: h.sit });
    if (h.box !== null) parcel(c, h.x, h.y - hop - h.h - (h.moving ? Math.abs(Math.sin(h.run)) * h.h * 0.06 : 0), h.h * 0.86, h.box);
    if (h.paper) paper(c, h.x + (h.arms === "read" ? 0 : h.h * 0.36 * h.face), h.y - h.h * (h.arms === "read" ? 0.3 : 1.06), h.h * 0.42, h.arms === "read" ? 0.05 : 0.2);
  }
  function draw() {
    const [sx, sy] = shoulderAt(her), sh: Pt = [sx * L.s + L.px, sy * L.s + L.py], hung = attached();
    pts = sleevePoints(sh, [L.cuff[0] + len, L.cuff[1] - reachNow * 0.35 * L.s + (len < 0 ? -len * 0.3 : 0)], L.cuff, L.s, clamp(vel / 50, -20, 20) + (hung && !still ? Math.sin(clock * 11) * 1.6 : 0), clock);
    const lk = loose ? looseNow() : null, lpts = lk ? limpPoints(lk[0], lk[1], L.s) : null, look = { hand: hung === 0 && len < 200 * L.s, key: withKey, strain, sewn };
    // everybody who isn't standing in the crowd, back row first
    const back: Agent[] = [], front: Agent[] = [], flying: Agent[] = [];
    for (const a of A) { if (a.mode === "tug") (line.indexOf(a.i) % 2 ? back : front).push(a); else if (a.mode === "heap" || a.mode === "sit") front.push(a); else if (a.mode === "go" || a.fresh) flying.push(a); }
    if (torn) front.sort((a, b) => a.y - b.y);
    const armPart = (c: C) => { if (torn) bareArm(c, pts, L.s); else sleeve(c, pts, L.s, look); };
    const scene = (v: View, parts: { back?: boolean; her?: boolean }) => {
      const c = v.c; begin(v); v.blank = false;
      const inside = (a: { x: number; y: number; h: number }) => a.x + a.h * 1.2 > v.x && a.x - a.h * 1.2 < v.x + v.w && a.y + a.h * 0.4 > v.y && a.y - a.h * 2.2 < v.y + v.h;
      if (parts.back) for (const a of back) if (inside(a)) small(c, a);
      if (parts.her) {
        c.save(); c.translate(L.px, L.py); c.scale(L.s, L.s); person(c, her);
        for (let j = 0; j < kept; j++) parcel(c, [250, 340, 295, 160, 205, 250][j % 6], [654, 654, 598, 654, 598, 542][j % 6], 66); // the ones the visitor said yes to
        c.restore();
      }
      if (v !== sky) armPart(c);
      if (lpts) sleeve(c, lpts, L.s, { ragged: true });
      if (arm && v === bandV) stranger(c, arm.x, L.gy - 92 * L.s, L.s, W, arm.note);
      for (const a of front) if (inside(a)) small(c, a);
      for (const a of flying) if (inside(a)) small(c, a);
      if (scraps && v === bandV) for (const d of [-1, 1]) { const u = clock - scraps.t; paper(c, scraps.x + d * u * 90 * L.s, Math.min(L.gy - 6 * L.s, scraps.y - u * 120 * L.s + u * u * 420 * L.s), 78 * L.s, d * Math.min(1.4, u * 2.4), d); }
      if (hero && inside(hero)) drawHero(c);
    };
    const q = (n: number) => n.toFixed(2);
    // her: repaint only when she, the arm, or somebody passing in front of her has moved
    const near = (hero && hero.x - hero.h * 1.2 < herV.x + herV.w) || flying.some((a) => a.x - a.h < herV.w && a.y > herV.y) || (loose && (loose.back || clock - loose.t < 0.6));
    const sig = Object.values(her).map(q).join() + q(len) + torn + q(strain) + sewn + withKey + kept + (hung ? Math.floor(clock * 30) : "") + (near ? Math.floor(clock * 30) : "");
    // when a whole crowd is on the move, she and the sky take turns
    const mass = !still && flying.length > 6; turn = 1 - turn;
    if (sig !== herV.sig && !(mass && turn)) { herV.sig = sig; scene(herV, { back: true, her: true }); }
    const busy = back.length + front.length + flying.length > 0 || hero || arm || loose || scraps || Math.abs(vel) > 1 || len > 1;
    if (busy || !bandV.blank || !bandV.sig) { scene(bandV, { back: true }); bandV.blank = !busy; bandV.sig = "drawn"; }
    const above = flying.some((a) => a.y - a.h * 2 < sky.y + sky.h && a.y > sky.y) || (hero && hero.y - hero.h * 2.1 < sky.y + sky.h && hero.y + hero.h * 0.2 > sky.y) || hover !== null;
    if ((above || !sky.blank) && !(mass && !turn)) {
      if (above) scene(sky, { back: L.wide }); else begin(sky); sky.blank = !above;
      if (hover !== null && A[hover]?.mode === "home") { const a = A[hover], z = dragging && !L.wide ? L.fh * 4 : L.fh * (L.wide ? 2 : 2.6), y = dragging && !L.wide ? a.y - 26 : a.y + 3; helper(sky.c, a.x, y, z, { big: true, t: still ? 0 : clock, arms: "up", mood: 1, ly: -0.1 }); if (a.box > 0.5) parcel(sky.c, a.x, y - z, z * 0.72); }
    }
    // the crowd: a few times a second it may blink and look round
    if (!still && !flying.length && clock - crowdTick > 0.2) { crowdTick = clock; crowdDirty = true; }
    if (crowdDirty && (still || !drawnAt || clock - drawnAt > (flying.length ? 0.12 : 0.045))) { crowdDirty = false; for (const a of A) a.fresh = false; drawnAt = clock || 0.001; drawCrowd(); }
  }
  /** A slow screen gets fewer pixels. */
  function late(gap: number) { if (!slow && D > 1.5 && (lag = lag * 0.95 + (gap > 26 ? 0.05 : 0)) > 0.6) { slow = true; layout(); } }

  return {
    setCast(m: Member[]) {
      members = m; hero = null; line = []; len = vel = 0; torn = 0; loose = null; yes.clear(); no.clear(); feet = []; kept = 0; hover = null;
      A = m.map((_, i) => ({ i, mode: "home", next: "home", x: 0, y: 0, h: 0, hx: 0, hy: 0, box: 0, run: 0, face: 1, spin: 0, off: rnd(), t0: 0, d: 0, x0: 0, y0: 0, h0: 0, arc: 0, sx: 0, fresh: false })); layout();
    },
    layout, step, draw, place, late, pull, bring, away, go, rip, mend, goal, yes, no,
    set fullest(n: number) { if (n !== fullest) { fullest = n; if (W) layout(); } },
    here: (d = 0.7, e: keyof typeof ease = "io") => go(L.tx, L.gy, L.hh, d, e),
    run: (x: number, d: number, e: keyof typeof ease = "io", slide = false) => go(x, L.gy, L.hh, d, e, slide),
    pop(k: "said" | "says") { pop[k] = still ? 1 : 0; place(); },
    gifts(on: boolean) { giftsOut = on; crowdDirty = true; }, notes(on: boolean) { notesAt = on ? clock || 0.001 : 0; crowdDirty = true; },
    keep(n: number) { if (!!n !== !!kept) { kept = n; layout(); } kept = n; },
    offer(on: boolean, k = on) { reach = on ? 150 : 0; withKey = k; },
    strain(v: number) { strain = v; },
    stranger(on: boolean, note = true) { if (on) arm = arm ? { ...arm, to: W - 250 * L.s, note } : { x: W + 80 * L.s, to: W - 250 * L.s, note }; else if (arm) arm = { ...arm, to: W + 160 * L.s, note }; },
    dropStranger() { arm = null; },
    tear(on: boolean) { scraps = on && hero ? { x: hero.x, y: hero.y - hero.h * 0.6, t: clock } : null; },
    calm() { Object.assign(goal, { sip: 0, shock: 0, nod: 0, annoy: 0, hide: 0 }); reach = 0; withKey = false; strain = 0; },
    /** These may not go at all: they sit in front, on the right. */
    sitOut(list: number[]) { for (const i of feet) if (!list.includes(i)) travel(A[i], "home", 0.5); list.filter((i) => !feet.includes(i)).forEach((i) => { line = line.filter((k) => k !== i); travel(A[i], "sit", 0.7); }); feet = [...list]; feet.forEach((i, j) => { A[i].sx = W - (j + 0.8) * L.ask * 1.35; if (A[i].mode === "sit") A[i].x = A[i].sx; }); },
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
