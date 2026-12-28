// Hash routes: #/, #/case/<id>, #/about, #/controls, #/results, #/run/<id>, #/review, #/record. Anything else, including
// a hash that doesn't decode, is the not-found page.

export const PAGES = ["start", "case", "about", "controls", "results", "run", "review", "record"] as const;
export type Route = { page: string; arg?: string; known: boolean };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/");
  const page = parts[0] || "start";
  let arg: string | undefined;
  try {
    arg = parts[1] ? decodeURIComponent(parts.slice(1).join("/")) : undefined;
  } catch {
    return { page, known: false };
  }
  return { page, arg, known: (PAGES as readonly string[]).includes(page) };
}
