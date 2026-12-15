// Turns docs/PORTFOLIO.md into the grouped sections the /docs page shows. One source: edit the markdown, the page follows.
import raw from "../../docs/PORTFOLIO.md?raw";

export type Shot = { file: string; alt: string };
export type DocSection = { id: string; n: number; h: string; body: string; shots: Shot[] };
export type DocGroup = { title: string; sections: DocSection[] };

const S = "/docs/screenshots/";

/** Pictures sit after the first paragraph of the section they explain. Each name has a -light.png and a -dark.png. */
const SHOTS: Record<number, Shot[]> = {
  3: [
    { file: S + "home", alt: "The home page: search at the top, property types, and listings with photos, price and place." },
    { file: S + "listing", alt: "A listing page with its photo gallery, the agency, contact buttons and the enquiry form." },
    { file: S + "home-mobile", alt: "The same listings on a phone." },
  ],
  4: [{ file: S + "search", alt: "A plain-English search turned into filters: bedrooms, place and budget." }],
  5: [{ file: S + "agency-listings", alt: "An agency's listings: status, photo, price, views and enquiries, with search, filters and CSV import." }],
  6: [
    { file: S + "pricing", alt: "The pricing page: Basic, Silver and Gold." },
    { file: S + "agency-premium", alt: "Premium packages inside the agency dashboard." },
  ],
  8: [
    { file: S + "sign-in", alt: "Signing in or creating an account." },
    { file: S + "agency-overview", alt: "The agency dashboard: live listings, views, enquiries and what needs attention." },
    { file: S + "agency-team", alt: "Team members, roles and the permissions each role has." },
  ],
  14: [{ file: S + "agency-analytics", alt: "Analytics for an agency: views, unique viewers, saves, contact clicks and enquiries over a date range." }],
};

const GROUPS: { title: string; from: number; to: number }[] = [
  { title: "The product", from: 1, to: 3 },
  { title: "How it works", from: 4, to: 7 },
  { title: "People and trust", from: 8, to: 11 },
  { title: "Running Hodii", from: 12, to: 15 },
  { title: "Under the hood", from: 16, to: 20 },
  { title: "Decisions and limits", from: 21, to: 23 },
];

const slug = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");

function parse() {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const title = (lines.find((l) => l.startsWith("# ")) ?? "# Hodii").slice(2).trim();
  const firstH2 = lines.findIndex((l) => l.startsWith("## "));
  const lede = lines.slice(1, firstH2).filter((l) => l.trim() && !l.startsWith("#") && !/^-{3,}$/.test(l.trim())).join("\n\n").trim();
  const sections: DocSection[] = [];
  let cur: DocSection | null = null; let buf: string[] = [];
  const flush = () => { if (cur) { cur.body = buf.join("\n").replace(/\n-{3,}\s*$/m, "").trim(); sections.push(cur); } buf = []; };
  for (const l of lines.slice(firstH2)) {
    const m = /^##\s+(\d+)\.\s+(.*)$/.exec(l);
    if (m) { flush(); const n = Number(m[1]); cur = { id: slug(`${n} ${m[2]}`), n, h: m[2]!.trim(), body: "", shots: SHOTS[n] ?? [] }; continue; }
    if (l.startsWith("## ")) { flush(); cur = null; continue; }
    if (cur) buf.push(l);
  }
  flush();
  const groups: DocGroup[] = GROUPS.map((g) => ({ title: g.title, sections: sections.filter((s) => s.n >= g.from && s.n <= g.to) })).filter((g) => g.sections.length);
  return { title, lede, groups };
}

export const docs = parse();
