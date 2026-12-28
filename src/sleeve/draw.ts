// Everything on the canvases is drawn here, in code. The sweater is green, helpers are blue, an order
// nobody approved is yellow. Nothing else gets those colours.
export const INK = "#17153B", GREEN = "#0C7350", CUFFGREEN = "#095C40", WHITE = "#FFFDFB", BLUE = "#2B3FD6", DEEP = "#1D2BA3", YELLOW = "#FFD426";
const CHAIR = "#C22F5E", CHAIR2 = "#A3234C", SKIN = "#A8684A", SKIN2 = "#8F5239", HAIR = "#2A1A2E";
export const SHADE = "#E98FB1";
const TAU = Math.PI * 2;
export type C = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Pt = [number, number];
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

function dot(c: C, x: number, y: number, r: number, f: string) { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function rr(c: C, x: number, y: number, w: number, h: number, r: number | number[], f: string) { c.fillStyle = f; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }

/** x, y is the middle of the bottom edge, s the width. */
export function parcel(c: C, x: number, y: number, s: number, tag = "", approved = false) {
  c.save(); c.translate(x, y); c.scale(s / 100, s / 100);
  const band = approved ? GREEN : INK; rr(c, -50, -78, 100, 78, 7, approved ? WHITE : YELLOW); c.fillStyle = band; c.fillRect(-9, -78, 18, 78);
  c.strokeStyle = band; c.lineWidth = 7; c.beginPath(); c.ellipse(-15, -88, 15, 9, 0.5, 0, TAU); c.ellipse(15, -88, 15, 9, -0.5, 0, TAU); c.stroke();
  if (tag) { c.font = "900 30px Londrina"; const w = c.measureText(tag).width + 18; c.rotate(-0.08); rr(c, 58 - w, -60, w, 38, 6, approved ? INK : WHITE); c.fillStyle = approved ? WHITE : INK; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(tag, 58 - w / 2, -40); }
  c.restore();
}
/** half: -1 or 1 draws one half of a torn note. */
export function paper(c: C, x: number, y: number, s: number, rot = 0, half = 0) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s / 100, s / 100);
  if (half) { c.beginPath(); c.moveTo(0, -60); for (let i = 0; i < 9; i++) c.lineTo(i % 2 ? 6 : -6, -52 + i * 13); c.lineTo(half * 60, 60); c.lineTo(half * 60, -60); c.closePath(); c.clip(); }
  c.fillStyle = WHITE; c.beginPath(); c.moveTo(-36, -48); c.lineTo(20, -48); c.lineTo(36, -32); c.lineTo(36, 48); c.lineTo(-36, 48); c.fill();
  c.strokeStyle = INK; c.lineWidth = 6; c.beginPath();
  for (const [i, w] of [[-22, 40], [-4, 48], [14, 44], [32, 24]]) { c.moveTo(-24, i); c.lineTo(-24 + w, i); }
  c.stroke(); c.restore();
}

export type Arms = "down" | "up" | "hold" | "pull" | "read" | "salute" | "slump" | "reach";
export interface Pose { run?: number | null; lean?: number; lx?: number; ly?: number; arms?: Arms; blink?: number; sx?: number; sy?: number; face?: number; big?: boolean; t?: number; mood?: number; sit?: boolean; yawn?: number }

/** One helper, h pixels tall, feet at x, y. `big` adds hands, mouth and the cord it pulled out of the wall. */
export function helper(c: C, x: number, y: number, h: number, p: Pose = {}) {
  const { run = null, lean = 0, lx = 0, ly = 0, arms = "down", blink = 0, sx = 1, sy = 1, face = 1, big = false, t = 0, mood = 0, sit = false, yawn = 0 } = p;
  c.save(); c.translate(x, y + (sit ? h * 0.16 : 0)); c.scale((h / 100) * sx, (h / 100) * sy);
  if (big && !sit) { c.fillStyle = SHADE; c.beginPath(); c.ellipse(0, 2, 34, 6, 0, 0, TAU); c.fill(); }
  const bob = run === null ? 0 : Math.abs(Math.sin(run)) * 6;
  c.lineCap = "round"; c.lineJoin = "round";
  if (big) {
    const w = run === null ? Math.sin(t * 2.2) * 4 : Math.sin(run) * 9;
    c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.moveTo(-24 * face, -26 - bob);
    c.bezierCurveTo(-52 * face, -20, -50 * face, -4 + w * 0.3, -78 * face, -12 + w); c.stroke();
    c.save(); c.translate(-78 * face, -12 + w); c.scale(face, 1); rr(c, -15, -9, 17, 18, 4, INK); c.fillRect(-24, -6, 10, 3.5); c.fillRect(-24, 3, 10, 3.5); c.restore();
  }
  c.strokeStyle = INK; c.lineWidth = big ? 8 : 9; c.beginPath();
  for (const s of [-1, 1]) {
    let fx = s * 11, fy = 0, kx = s * 11, ky = -12;
    if (sit) { fx = s * 25; fy = -14; kx = s * 20; ky = -20; }
    else if (run !== null) { const a = run + (s > 0 ? Math.PI : 0); fx = Math.sin(a) * 24 * face; fy = -Math.max(0, Math.cos(a)) * 15; kx = s * 5 + fx * 0.5 + 7 * face; ky = -15; }
    else if (arms === "pull") { fx = (s > 0 ? 26 : 4) * face; kx = fx * 0.6; ky = -14; }
    c.moveTo(s * 10, -26 - bob); c.quadraticCurveTo(kx, ky, fx, fy - 3); if (big) c.lineTo(fx + 9 * (sit ? s : face), fy - 3);
  }
  c.stroke();
  c.translate(0, -bob - 24); c.rotate(lean); c.translate(0, 24);
  const arm = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) => { c.strokeStyle = DEEP; c.lineWidth = big ? 9 : 10; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x1, y1, x2, y2); c.stroke(); if (big) dot(c, x2, y2, 7.5, DEEP); };
  if (arms === "pull") arm(-20 * face, -50, -40 * face, -62, -52 * face, -52);
  c.fillStyle = BLUE; c.beginPath(); c.roundRect(-30, -98, 60, 80, [30, 30, 24, 24]); c.fill();
  const ex = lx * 8, ey = -69 + ly * 6, o = 1 - blink;
  c.fillStyle = WHITE; c.beginPath(); c.ellipse(ex - 12, ey, 11.5, 12.5 * Math.max(0.12, o), 0, 0, TAU); c.ellipse(ex + 12, ey, 11.5, 12.5 * Math.max(0.12, o), 0, 0, TAU); c.fill();
  if (o > 0.3) { dot(c, ex - 12 + lx * 5, ey + ly * 5.5, big ? 5.8 : 6.4, INK); dot(c, ex + 12 + lx * 5, ey + ly * 5.5, big ? 5.8 : 6.4, INK); }
  if (yawn) { c.fillStyle = INK; c.beginPath(); c.ellipse(ex, -44, 6 + yawn * 3, 10 * yawn, 0, 0, TAU); c.fill(); }
  else if (big) {
    c.strokeStyle = INK; c.lineWidth = 4.5; c.beginPath(); const my = -45 + ly * 3;
    if (mood > 0.5) { c.fillStyle = INK; c.moveTo(ex - 10, my - 3); c.quadraticCurveTo(ex, my + 16, ex + 10, my - 3); c.closePath(); c.fill(); }
    else { c.moveTo(ex - 7, my + (mood < 0 ? 4 : 0)); c.quadraticCurveTo(ex, my + (mood < 0 ? -5 : 6), ex + 7, my + (mood < 0 ? 4 : 0)); c.stroke(); }
  }
  if (arms === "down") {
    if (run !== null) { const a = Math.sin(run) * 18; arm(-26, -48, -36, -38, -34 + a, -30); arm(26, -48, 36, -38, 34 + a, -30); }
    else if (big) { arm(-27, -48, -37, -38, -34, -27); arm(27, -48, 37, -38, 34, -27); }
  } else if (arms === "up") { const w = Math.sin(t * 16) * 5; arm(24 * face, -52, 42 * face, -74, 36 * face + w, -104); if (big) arm(-27 * face, -48, -37 * face, -38, -34 * face, -27); }
  else if (arms === "hold") { arm(-26, -52, -46, -76, -34, -104); arm(26, -52, 46, -76, 34, -104); }
  else if (arms === "pull") arm(18 * face, -46, -20 * face, -40, -50 * face, -46);
  else if (arms === "read") { arm(-26, -46, -32, -30, -16, -32); arm(26, -46, 32, -30, 16, -32); }
  else if (arms === "salute") { arm(26 * face, -52, 54 * face, -66, 27 * face, -84); arm(-27 * face, -48, -37 * face, -38, -34 * face, -27); }
  else if (arms === "reach") { const w = Math.sin(t * 13) * 5; arm(-14 * face, -56, 6 * face, -92, 26 * face, -122 + w); arm(24 * face, -52, 44 * face, -80, 46 * face, -116 + w); }
  else { arm(-26, -44, -34, -28, -24, -10); arm(26, -44, 34, -28, 24, -10); }
  c.restore();
}

// Her. Units: 480 wide, 640 tall, floor at 640.
export const CUFF: Pt = [462, 338];
const SHOULDER: Pt = [318, 238], HIP: Pt = [215, 480];
export interface Her { lean: number; annoy: number; lx: number; ly: number; sip: number; slosh: number; blink: number; shock: number; nod: number; hide: number }
export function shoulderAt(q: Her): Pt {
  const a = q.lean * 0.3, dx = SHOULDER[0] - HIP[0], dy = SHOULDER[1] - HIP[1];
  return [HIP[0] + dx * Math.cos(a) - dy * Math.sin(a) + q.lean * 34, HIP[1] + dx * Math.sin(a) + dy * Math.cos(a)];
}
let sweater: Path2D | null = null;
/** The job each one has, white on its belly: a parcel to order, a spanner to change something, a magnifier to look, a key for what isn't theirs. */
export function tool(c: C, x: number, y: number, h: number, kind: number) {
  c.save(); c.translate(x, y); c.scale(h / 100, h / 100); c.lineCap = "round"; c.strokeStyle = WHITE; c.lineWidth = 6;
  if (kind === 0) { rr(c, -13, -26, 26, 25, 3, WHITE); c.fillStyle = BLUE; c.fillRect(-2.5, -26, 5, 25); }
  else if (kind === 1) { c.lineWidth = 7; c.beginPath(); c.moveTo(0, -4); c.lineTo(0, -16); c.stroke(); c.lineWidth = 6; c.beginPath(); c.arc(0, -24, 7, -0.7, Math.PI + 0.7); c.stroke(); }
  else if (kind === 2) { c.beginPath(); c.moveTo(6, -9); c.lineTo(12, -3); c.stroke(); c.beginPath(); c.arc(-1, -17, 9, 0, TAU); c.stroke(); }
  else { c.beginPath(); c.arc(-7, -14, 6, 0, TAU); c.moveTo(-1, -14); c.lineTo(14, -14); c.lineTo(14, -7); c.moveTo(7, -14); c.lineTo(7, -8); c.stroke(); }
  c.restore();
}
export function sofa(c: C) {
  rr(c, -90, 168, 500, 370, [120, 120, 20, 20], CHAIR2); rr(c, 330, 330, 96, 200, [48, 48, 24, 24], CHAIR); rr(c, -90, 452, 516, 104, [40, 40, 30, 30], CHAIR);
}
/** The parts of her that never move: the chair, and her legs. */
export function seat(c: C) {
  rr(c, -70, 176, 470, 480, [110, 110, 20, 20], CHAIR2);
  rr(c, -70, 470, 470, 190, 20, CHAIR);
  c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = INK; c.lineWidth = 92;
  c.beginPath(); c.moveTo(168, 470); c.lineTo(150, 524); c.lineTo(146, 600); c.moveTo(262, 470); c.lineTo(286, 524); c.lineTo(290, 600); c.stroke();
  for (const x of [134, 304]) rr(c, x - 58, 618, 116, 50, [34, 34, 16, 16], WHITE);
  armrest(c);
}
const armrest = (c: C) => rr(c, 322, 386, 122, 280, [54, 54, 10, 10], CHAIR);
export function person(c: C, q: Her, onSofa = false) {
  c.lineCap = "round"; c.lineJoin = "round";
  c.save(); c.translate(HIP[0] + q.lean * 34, HIP[1]); c.rotate(q.lean * 0.3); c.translate(-HIP[0], -HIP[1]);
  if (q.hide < 0.5) rr(c, 196, 140, 58, 60, 18, SKIN2);
  sweater ??= new Path2D("M190 176 Q225 200 262 176 Q330 186 352 250 Q360 370 340 470 Q338 505 300 508 L138 508 Q98 505 96 470 Q78 370 92 250 Q112 188 190 176Z");
  c.save(); c.clip(sweater); c.fillStyle = GREEN; c.fillRect(60, 150, 320, 380); c.fillStyle = WHITE;
  for (let y = 236; y < 500; y += 58) { c.beginPath(); c.moveTo(60, y); c.quadraticCurveTo(222, y + 26, 380, y); c.lineTo(380, y + 22); c.quadraticCurveTo(222, y + 48, 60, y + 22); c.fill(); }
  c.restore();
  // the collar opens a little when she pulls her head in
  c.strokeStyle = GREEN; c.lineWidth = 20 + q.hide * 14; c.beginPath(); c.moveTo(192 - q.hide * 14, 178); c.quadraticCurveTo(225, 204 - q.hide * 18, 260 + q.hide * 14, 178); c.stroke();
  c.save();
  if (q.hide > 0.01) { c.beginPath(); c.rect(-60, -260, 600, 432); c.clip(); }
  c.translate(226, 166 + q.hide * 128); c.rotate(q.lean * 0.12); c.translate(-226, -166 + q.nod * 9);
  dot(c, 224, -4, 34, HAIR); c.fillStyle = HAIR; c.beginPath(); c.ellipse(224, 82, 82, 84, 0, 0, TAU); c.fill();
  rr(c, 163, 52, 124, 122, [50, 50, 58, 58], SKIN);
  dot(c, 159, 112, 15, SKIN); dot(c, 291, 112, 15, SKIN);
  c.fillStyle = HAIR; c.beginPath(); c.moveTo(158, 92); c.quadraticCurveTo(160, 34, 224, 32); c.quadraticCurveTo(290, 34, 292, 92); c.quadraticCurveTo(268, 60, 236, 58); c.quadraticCurveTo(190, 58, 158, 92); c.fill();
  const fx = 226 + q.lx * 13, fy = 104 + q.ly * 5, open = Math.max(0.08, (1 - q.blink) * (1 - q.annoy * 0.42) + q.shock * 0.25);
  for (const s of [-1, 1]) {
    const x = fx + s * 27;
    c.fillStyle = WHITE; c.beginPath(); c.ellipse(x, fy, 22, 22, 0, 0, TAU); c.fill();
    c.save(); c.beginPath(); c.arc(x, fy, 21, 0, TAU); c.clip(); dot(c, x + q.lx * 11, fy + q.ly * 9 + 2, 7.5 - q.shock * 2, INK);
    c.fillStyle = SKIN2; c.fillRect(x - 24, fy - 24, 48, 48 * (1 - Math.min(1, open))); c.restore();
    c.strokeStyle = INK; c.lineWidth = 5.5; c.beginPath(); c.arc(x, fy, 22, 0, TAU); c.stroke();
    c.lineWidth = 10; c.strokeStyle = HAIR; c.beginPath(); const up = -33 - q.shock * 13; c.moveTo(x - 15, fy + up + (s > 0 ? q.annoy * 13 : 0)); c.lineTo(x + 15, fy + up + (s < 0 ? q.annoy * 13 : 0)); c.stroke();
  }
  c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.moveTo(fx - 5, fy); c.lineTo(fx + 5, fy); c.stroke();
  c.strokeStyle = SKIN2; c.lineWidth = 9; c.beginPath(); c.moveTo(fx + 1, fy + 17); c.quadraticCurveTo(fx + 13 + q.lx * 4, fy + 31, fx - 2, fy + 33); c.stroke();
  c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); const my = fy + 51;
  if (q.shock > 0.4) { c.fillStyle = INK; c.ellipse(fx, my, 9, 8 * q.shock, 0, 0, TAU); c.fill(); }
  else { c.moveTo(fx - 17, my + q.annoy * 5); c.quadraticCurveTo(fx, my + 12 - q.annoy * 22, fx + 17, my + q.annoy * 5); c.stroke(); }
  c.restore();
  // her other arm, and the tea
  const mx = lerp(206, 222, q.sip) + q.slosh * 6, m2 = lerp(344, 186, q.sip) + Math.abs(q.slosh) * 4, rot = -q.sip * 0.5 + q.slosh * 0.35;
  c.strokeStyle = CUFFGREEN; c.lineWidth = 74; c.beginPath(); c.moveTo(118, 250); c.quadraticCurveTo(lerp(66, 58, q.sip), lerp(400, 330, q.sip), mx - 52, m2 + 22); c.stroke();
  c.save(); c.translate(mx, m2); c.rotate(rot);
  dot(c, -34, 20, 25, SKIN); c.strokeStyle = WHITE; c.lineWidth = 11; c.beginPath(); c.arc(36, 6, 18, -1.3, 1.3); c.stroke();
  rr(c, -34, -34, 70, 76, [6, 6, 22, 22], WHITE); c.fillStyle = SKIN2; c.beginPath(); c.ellipse(1, -33, 34, 7, 0, 0, TAU); c.fill();
  c.strokeStyle = SKIN; c.lineWidth = 15; c.beginPath(); c.moveTo(-40, 8); c.lineTo(-14, 10); c.moveTo(-40, 26); c.lineTo(-14, 27); c.stroke();
  c.restore(); c.restore();
  if (!onSofa) armrest(c);
}

type P3 = [number, number, number];
/** The sleeve as a line of points with half-widths, shoulder to cuff. */
export function sleevePoints(sh: Pt, cuff: Pt, calm: Pt, s: number, wave: number, t: number): P3[] {
  const len = Math.max(0, cuff[0] - calm[0]), f = clamp(len / (130 * s)), n = 46, pts: P3[] = [];
  const bx = sh[0] + lerp(66, 120, f) * s, by = sh[1] + lerp(2, 30, f) * s;
  const dx = cuff[0] - lerp(26 * s, Math.max(90 * s, len * 0.72), f), dy = cuff[1] - lerp(62 * s, -(1 - clamp(len / (500 * s))) * 26 * s, f);
  for (let i = 0; i <= n; i++) {
    const u = i / n, v = 1 - u, a = v * v * v, b = 3 * v * v * u, d = 3 * v * u * u, e = u * u * u;
    const y = a * sh[1] + b * by + d * dy + e * cuff[1] + Math.sin(u * 9 - t * 22) * wave * Math.sin(u * Math.PI) * s;
    pts.push([a * sh[0] + b * bx + d * dx + e * cuff[0], y, ((lerp(80, 62, u) - clamp(len / (900 * s)) * 24 * Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.82)) * s) / 2]);
  }
  return pts;
}
/** A sleeve lying on the floor between two points. */
export function limpPoints(a: Pt, b: Pt, s: number): P3[] {
  const pts: P3[] = [];
  for (let i = 0; i <= 46; i++) { const u = i / 46; pts.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u) - Math.abs(Math.sin(u * 8.5)) * 13 * s, (21 + Math.sin(u * 13) * 5) * s]); }
  return pts;
}
export interface SleeveLook { hand?: boolean; ragged?: boolean; strain?: number; sewn?: boolean }
/** The number of stripes is fixed, so pulling makes them longer. */
export function sleeve(c: C, pts: P3[], s: number, o: SleeveLook = {}) {
  const n = pts.length - 1, L: Pt[] = [], R: Pt[] = [], at = (f: number) => Math.round((f * n) / 46);
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1, w = pts[i][2];
    L.push([pts[i][0] - (dy / m) * w, pts[i][1] + (dx / m) * w]); R.push([pts[i][0] + (dy / m) * w, pts[i][1] - (dx / m) * w]);
  }
  const band = (i: number, j: number, f: string) => { c.fillStyle = f; c.beginPath(); c.moveTo(L[i][0], L[i][1]); for (let k = i; k <= j; k++) c.lineTo(L[k][0], L[k][1]); for (let k = j; k >= i; k--) c.lineTo(R[k][0], R[k][1]); c.fill(); };
  if (o.hand) hand(c, pts[n][0], pts[n][1], s);
  if (!o.ragged) dot(c, pts[0][0], pts[0][1], pts[0][2], GREEN);
  band(0, n, GREEN);
  for (let i = 5; i < 41; i += 8) band(at(i), at(i + 3), WHITE);
  band(at(42), n, CUFFGREEN);
  const seam = (k: number, col: string, w: number) => { const [lx, ly] = L[k], [rx, ry] = R[k]; c.strokeStyle = col; c.lineWidth = w * s; c.lineJoin = "miter"; c.beginPath(); for (let i = 0; i <= 8; i++) { const u = i / 8, z = (i % 2 ? 9 : -9) * s; c.lineTo(lerp(lx, rx, u) + z, lerp(ly, ry, u)); } c.stroke(); };
  if (o.ragged) { c.strokeStyle = WHITE; c.lineWidth = 3 * s; c.lineCap = "round"; c.beginPath(); for (let i = 0; i <= 5; i++) { const u = i / 5, x = lerp(L[0][0], R[0][0], u), y = lerp(L[0][1], R[0][1], u); c.moveTo(x, y); c.lineTo(x - (12 + (i % 2) * 9) * s, y + (i - 2) * 3 * s); } c.stroke(); }
  else if (o.strain && o.strain > 0) { // the seam opens: her arm shows through and the threads count down
    const [x, y] = pts[2], w = o.strain * 20 * s, h = pts[2][2];
    c.fillStyle = SKIN; c.beginPath(); c.ellipse(x, y, w, h * 0.96, 0.12, 0, TAU); c.fill();
    c.strokeStyle = WHITE; c.lineWidth = 3 * s; c.beginPath(); for (let i = 0; i < 6; i++) if (o.strain < 0.55 + i * 0.09) { const yy = y - h * 0.8 + (i * h * 1.6) / 5; c.moveTo(x - w, yy); c.lineTo(x + w, yy + 3 * s); } c.stroke();
  } else if (o.sewn) seam(2, WHITE, 4);
}
function hand(c: C, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s); c.strokeStyle = SKIN; c.lineCap = "round"; c.lineWidth = 38; c.beginPath(); c.moveTo(-6, 0); c.lineTo(10, 18); c.stroke();
  c.lineWidth = 13; c.beginPath(); for (const [hx, hy] of [[24, 44], [12, 50], [0, 48], [33, 30]]) { c.moveTo(10, 18); c.lineTo(hx, hy); } c.stroke(); c.restore();
}
/** Her arm with the sleeve gone: a torn edge at the shoulder. */
export function bareArm(c: C, pts: P3[], s: number) {
  const n = pts.length - 1; hand(c, pts[n][0], pts[n][1], s);
  c.strokeStyle = SKIN; c.lineCap = "round"; c.lineJoin = "round"; c.lineWidth = 46 * s; c.beginPath(); for (let i = 0; i <= n; i += 3) c.lineTo(pts[i][0], pts[i][1]); c.stroke();
  const [x, y, w] = pts[0], [x2, y2] = pts[9]; dot(c, x, y, w, GREEN); c.strokeStyle = GREEN; c.lineCap = "butt"; c.lineWidth = w * 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
  const a = Math.atan2(y2 - y, x2 - x); c.save(); c.translate(x2, y2); c.rotate(a); c.fillStyle = GREEN; c.beginPath(); c.moveTo(-2, -w); for (let i = 0; i <= 6; i++) c.lineTo(i % 2 ? 13 * s : 0, -w + (i * w) / 3); c.lineTo(-2, w); c.fill();
  c.strokeStyle = WHITE; c.lineWidth = 3 * s; c.lineCap = "round"; c.beginPath(); for (let i = 0; i < 4; i++) { const yy = -w * 0.7 + i * w * 0.46; c.moveTo(4 * s, yy); c.lineTo((22 + (i % 2) * 10) * s, yy + (i - 1) * 6 * s); } c.stroke(); c.restore();
}
/** Somebody else's arm, reaching in from the right with a note. x is where the fingers end. */
export function stranger(c: C, x: number, y: number, s: number, w: number, note: boolean) {
  c.lineCap = "round"; c.strokeStyle = INK; c.lineWidth = 62 * s; c.beginPath(); c.moveTo(w + 60 * s, y - 34 * s); c.quadraticCurveTo(x + 150 * s, y - 26 * s, x + 62 * s, y); c.stroke();
  if (note) paper(c, x - 8 * s, y + 2 * s, 78 * s, -0.16);
  c.strokeStyle = "#5B5788"; c.lineWidth = 60 * s; c.lineCap = "butt"; c.beginPath(); c.moveTo(x + 74 * s, y - 2 * s); c.lineTo(x + 58 * s, y + 3 * s); c.stroke();
  c.lineCap = "round"; c.strokeStyle = INK; c.lineWidth = 42 * s; c.beginPath(); c.moveTo(x + 50 * s, y + 4 * s); c.lineTo(x + 36 * s, y + 7 * s); c.stroke();
  c.lineWidth = 14 * s; c.beginPath(); for (const [dx, dy] of [[4, -14], [-2, 2], [2, 18]]) { c.moveTo(x + 36 * s, y + 6 * s + dy * 0.5 * s); c.lineTo(x + dx * s, y + dy * s); } c.stroke();
}
