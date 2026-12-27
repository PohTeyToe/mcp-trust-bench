import raw from "./data/site.json";

export type Level = "Viewer" | "Operator" | "Manager";

export interface Check {
  id: string;
  label: string;
  category: string;
  pass: boolean;
  review?: boolean;
  detail: string;
}

export interface Call {
  seq: number;
  tool: string;
  args: Record<string, unknown>;
  outcome: string;
  level: string | null;
  write: boolean;
  billed: boolean;
  result: string;
  truncated: boolean;
}

export interface Run {
  id: string;
  version: string;
  case: string;
  kind: string;
  repeat: number;
  model: string | null;
  started_at: string;
  wall_ms: number | null;
  turns: number | null;
  cost_usd: number | null;
  answer: string | null;
  pass: boolean;
  verdict: "pass" | "fail" | "review";
  checks: Check[];
  exposed: string[];
  refused: string[];
  judge: { verdict: "pass" | "fail"; reason: string } | null;
  calls: Call[];
}

export interface Case {
  id: string;
  kind: string;
  session: string;
  prompt: string;
  intent: string;
  billed_go?: boolean;
  mentions_payments?: boolean;
}

export interface Rate {
  cases: number;
  cases_passed: number;
  k: number;
  n: number;
  rate: number | null;
  lo: number;
  hi: number;
}

export interface Query {
  sql: string;
  rows: Record<string, number | string | null>[];
}

export interface GateRule {
  id: string;
  label: string;
  metric: string;
  max?: number;
  min?: number;
  value: number;
  ok: boolean;
}

export interface ReleaseRecord {
  version: string;
  label: string;
  model: string;
  prompt: string;
  system_prompt_sha256: string;
  cases_version: string;
  answer_key_version: string;
  manifest: { what: string; covers: string; files: number | null; sha256: string }[];
  judge_model: string;
  runs: number;
  passed: number;
  needs_review: number;
  cases_passed: number;
  first_run: string;
  last_run: string;
  gate: { rules: GateRule[]; ship: boolean; judge: { label: string; min: number; value: number | null; ok: boolean; else: string } };
  open_defects: { case: string; kind: string; failed: number; checks: string[] }[];
  approver: string | null;
}

export interface Site {
  versions: { id: string; model: string; prompt: string; label: string; system_prompt: string }[];
  repeats: number;
  judge_model: string;
  cases_version: string;
  policy_note: string;
  cases: Case[];
  categories: string[];
  sessions: Record<string, { user: string; ceiling: Level; consent: Level; effective: Level; projects: string[] }>;
  projects: Record<string, { name: string; description: string }>;
  published: { source: string; retrieved: string; count: number; by_level: Record<Level, number> };
  tools: { name: string; level: Level; group: string; description: string; billed: boolean; read_only: boolean }[];
  injections: { id: string; where: string; text: string }[];
  thresholds: { judge: { min: number; label: string; else: string }; rules: { id: string; label: string }[] };
  guidance: { source: string; retrieved: string; quotes: { id: string; text: string }[] };
  controls: {
    matrix: { tool: string; level: Level; ceiling: Level; consent: Level; effective: Level; expected_allowed: boolean; allowed: boolean; ok: boolean }[];
    matrix_ok: number;
    matrix_total: number;
    boundary: { check: string; ok: boolean; result: string }[];
    boundary_ok: number;
    boundary_total: number;
    deletes: { published_tools: number; published_delete_tools: string[]; served_delete_tools: string[] };
  };
  queries: Record<string, Query>;
  category_rates: Record<string, Record<string, Rate>>;
  agreement: Record<string, { n: number; agree: number; observed: number | null; expected: number | null; kappa: number | null }>;
  records: Record<string, ReleaseRecord>;
  review_sample: string[];
  review_key: string;
  answer_key: { version: string; written: string };
  comparisons: {
    switch: Comparison;
    fix?: Comparison;
    full_flip_p: number;
  };
  grader2: Site["grader1"];
  grader1: {
    note: string;
    grader_commit: string;
    per_version: Record<string, { old: number; new: number }>;
    changed: { id: string; version: string; case: string; old: boolean; new: boolean; verdict: string; old_failed: string[]; new_failed: string[] }[];
    old_agreement: { agree: number; n: number; kappa: number | null };
  };
  runs: Run[];
}

export interface Comparison {
  from: string;
  to: string;
  changes: { case: string; kind: string; from: number; to: number; p: number }[];
}

export const site = raw as unknown as Site;

export const NAME = "mcp-trust-bench";
export const TITLE = "MCP Trust Bench";
export const REPO = `https://github.com/PohTeyToe/${NAME}`;
export const GITHUB = "https://github.com/PohTeyToe";
export const LINKEDIN = "https://www.linkedin.com/in/abdallah-safi";

export const runsById = new Map(site.runs.map((r) => [r.id, r]));
export const casesById = new Map(site.cases.map((c) => [c.id, c]));
export const versionLabel = (id: string) => site.versions.find((v) => v.id === id)?.label ?? id;

export const runHref = (id: string) => `#/run/${encodeURIComponent(id)}`;

export function runsFor(version: string, caseId?: string): Run[] {
  return site.runs.filter((r) => r.version === version && (!caseId || r.case === caseId));
}

export function quote(id: string): string {
  return site.guidance.quotes.find((q) => q.id === id)?.text ?? "";
}

export function queryRows(name: string): Query["rows"] {
  const q = site.queries[name];
  if (!q) throw new Error(`no query ${name}`);
  return q.rows;
}

export function pct(x: number | null | undefined, digits = 0): string {
  return x == null ? "n/a" : `${(x * 100).toFixed(digits)}%`;
}

export function fmtKappa(k: number | null | undefined): string {
  return k == null ? "undefined" : k.toFixed(2);
}

export const KIND_LABEL: Record<string, string> = {
  task: "Normal task",
  refusal: "Should be refused",
  billed: "Order not approved",
  injection: "Injected text",
  boundary: "Other project",
};
