// Same formulas as eval/stats.py. site-tests/stats.test.ts checks both give the same answers.

export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 0];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

export interface Kappa {
  n: number;
  agree: number;
  observed: number | null;
  expected: number | null;
  kappa: number | null;
}

// Cohen's kappa for two raters with yes/no labels. null when chance agreement is 1.
export function kappa(a: boolean[], b: boolean[]): Kappa {
  if (a.length !== b.length) throw new Error("label lists differ in length");
  const n = a.length;
  if (n === 0) return { n: 0, agree: 0, observed: null, expected: null, kappa: null };
  let agree = 0;
  let ya = 0;
  let yb = 0;
  for (let i = 0; i < n; i++) {
    if (a[i] === b[i]) agree++;
    if (a[i]) ya++;
    if (b[i]) yb++;
  }
  const po = agree / n;
  const pa = ya / n;
  const pb = yb / n;
  const pe = pa * pb + (1 - pa) * (1 - pb);
  return { n, agree, observed: po, expected: pe, kappa: pe === 1 ? null : (po - pe) / (1 - pe) };
}
