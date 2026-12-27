// Keyword research helper (see src/keywordResearch.ts).
//   npx tsx scripts/keywords.ts next <source> [n]  -> the next seeds to search with that source
//   npx tsx scripts/keywords.ts save <file.json>   -> store one search (a ResearchRun JSON)
//   npx tsx scripts/keywords.ts summary            -> what Agent 1 will see in its next run
// Sources: ubersuggest (3 seeds per search), semrush (1), answerthepublic (1), google-trends (5)
import { readFileSync } from "node:fs";
import { nextSeeds, recentResearch, saveResearch, SOURCES, type ResearchRun, type Source } from "../src/keywordResearch.js";

const DEFAULT_N: Record<Source, number> = { ubersuggest: 3, semrush: 1, answerthepublic: 1, "google-trends": 5 };
const [cmd, a, b] = process.argv.slice(2);

if (cmd === "next" && SOURCES.includes(a as Source)) {
  console.log(nextSeeds(a as Source, Number(b) || DEFAULT_N[a as Source]).join("\n"));
} else if (cmd === "save" && a) {
  const run = JSON.parse(readFileSync(a, "utf8")) as ResearchRun;
  if (!SOURCES.includes(run.source) || !run.seed || !Array.isArray(run.rows) || !run.rows.length) throw new Error("Not a valid research run");
  console.log(`Saved ${run.rows.length} rows for ${run.source} "${run.seed}" -> data/keyword-research/${saveResearch(run)}`);
} else if (cmd === "summary") {
  const r = recentResearch();
  console.log(`Runs:\n  ${r.runs.join("\n  ")}`);
  console.log(`Volumes: ${r.volumes.length} | questions: ${r.questions.length} | trends rows: ${r.trends.length}`);
  for (const v of r.volumes.slice(0, 15)) console.log(`  ${String(v.volume).padStart(7)}  sd ${v.sd ?? "-"}  ${v.keyword} (${v.source})`);
  for (const t of r.trends.slice(0, 20)) console.log(`  trends ${t.kind}: ${t.keyword} ${t.interest ?? t.change ?? ""}${t.relatedTo ? ` <- ${t.relatedTo}` : ""}`);
} else {
  console.log(`Usage: keywords.ts next <${SOURCES.join("|")}> [n] | save <file.json> | summary`);
}
