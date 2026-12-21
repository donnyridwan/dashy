// Quality gate: checks every widget against the rows its query really returns.
// Blocking issues stop the save so Claude fixes them before anyone sees the dashboard.
import type { Spec, Widget } from "./spec";
import type { QueryResult } from "./userdb";

export type Finding = { where: string; issue: string };

const RANKISH = /peringkat|rank|^no\.?$|^#$|tahun|year|(^|_)id$/i;
const num = (v: unknown) => (v === null || v === undefined || v === "" ? NaN : Number(v));
const isNumCol = (rows: QueryResult["rows"], c: string) => rows.some((r) => Number.isFinite(num(r[c])));
const zeroish = (v: unknown) => {
  const n = num(v);
  return !Number.isFinite(n) || n === 0;
};

export function lintWidget(w: Widget, { columns, rows }: QueryResult): { block: string[]; note: string[] } {
  const block: string[] = [];
  const note: string[] = [];
  if (w.type === "kpi") {
    if (!rows.length) block.push("KPI query returns no row.");
    else if (!Number.isFinite(num(rows[0][columns[0]]))) block.push(`KPI value (first column "${columns[0]}") is empty or not a number.`);
    return { block, note };
  }
  if (!rows.length) {
    block.push("Query returns no rows, so the card would be empty. Pick a period or table that has data.");
    return { block, note };
  }
  if (w.type === "tracker") {
    if (columns.length < 2) block.push("Tracker needs two columns: label and status.");
    if (rows.length > 90) block.push(`Tracker has ${rows.length} blocks; keep at most 90.`);
    return { block, note };
  }
  const measures = columns.slice(1).filter((c) => isNumCol(rows, c));

  if (w.type === "table") {
    if (rows.length > 60) block.push(`Table has ${rows.length} rows. Aggregate further or show the top 10-20.`);
    const numCols = columns.filter((c) => isNumCol(rows, c) && !RANKISH.test(c));
    if (numCols.length) {
      const empty = rows.filter((r) => numCols.every((c) => zeroish(r[c]))).length;
      if (empty / rows.length > 0.4) block.push(`${Math.round((empty / rows.length) * 100)}% of the rows are zero or empty. Leave out periods/groups without data, or use a chart.`);
    }
    const first = columns[0];
    const distinct = new Set(rows.map((r) => String(r[first]))).size;
    if (rows.length > 12 && distinct <= rows.length / 2) {
      block.push(`Values in the first column "${first}" repeat (${distinct} distinct in ${rows.length} rows): long format. Pivot it (one row per ${first}, one column per group) or use a line/bar chart.`);
    }
    if (w.format !== "number" && !w.columns.length && numCols.length > 1) {
      note.push("Numeric columns share one format; set columns so counts and ranks are not shown as money.");
    }
    return { block, note };
  }

  if (!measures.length) {
    block.push(`No numeric column after the label column "${columns[0]}".`);
    return { block, note };
  }
  const allZero = measures.filter((c) => rows.every((r) => zeroish(r[c])));
  if (allZero.length) block.push(`Series ${allZero.map((c) => `"${c}"`).join(", ")} is zero or empty in every row.`);

  if (w.type === "line" || w.type === "area" || w.type === "spark") {
    if (rows.length < 3) block.push(`${w.type} chart has only ${rows.length} point(s). Use a KPI or bar chart, or a longer period.`);
    const most = w.type === "spark" ? 6 : 3;
    if (measures.length > most) block.push(`${w.type} chart has ${measures.length} series; keep at most ${most}.`);
    const gaps = rows.filter((r) => measures.every((c) => zeroish(r[c]))).length;
    if (rows.length >= 4 && gaps / rows.length >= 0.5) block.push(`${gaps} of ${rows.length} points have no data. Start the period where the data starts.`);
  }
  if (w.type === "stacked_bar" && measures.length < 2) block.push("Stacked bar needs at least 2 series; use bar for one.");
  if (w.type === "stacked_bar" && measures.length > 6) block.push(`Stacked bar has ${measures.length} series; keep at most 6.`);
  if (w.type === "combo" && measures.length !== 2) block.push(`Combo chart needs exactly 2 numeric columns (bars, then line); it has ${measures.length}.`);
  if (w.type === "diverging" && measures.length !== 1) block.push(`Diverging chart needs exactly 1 numeric column; it has ${measures.length}.`);
  if ((w.type === "bar" || w.type === "stacked_bar" || w.type === "combo" || w.type === "diverging") && rows.length > 24) block.push(`Bar chart has ${rows.length} bars. Show the top 10-15 or group the rest as "Lainnya".`);
  if (w.type === "donut" || w.type === "pie") {
    const vals = rows.map((r) => num(r[measures[0]]));
    if (rows.length > 8) block.push(`${w.type} has ${rows.length} slices. Keep the top 6-7 and group the rest as "Lainnya".`);
    if (vals.some((v) => v < 0)) block.push("Donut has negative values.");
    const total = vals.reduce((s, v) => s + (Number.isFinite(v) && v > 0 ? v : 0), 0);
    if (total > 0 && Math.max(...vals) / total > 0.95) block.push("One slice is over 95% of the donut. Show it as a KPI instead.");
  }
  if (w.type === "progress" && rows.length > 12) block.push(`Progress list has ${rows.length} rows; keep at most 12.`);
  return { block, note };
}

export function lintSpec(spec: Spec, results: Map<Widget, QueryResult>): { block: Finding[]; note: Finding[] } {
  const block: Finding[] = [];
  const note: Finding[] = [];
  const all = spec.sections.flatMap((s, si) => s.widgets.map((w, wi) => ({ w, where: `sections[${si}].widgets[${wi}] "${w.title}"` })));
  if (all.length > 14) block.push({ where: "dashboard", issue: `${all.length} widgets is too many to read; keep at most 14 and drop the weakest.` });
  const kpis = all.filter((x) => x.w.type === "kpi").length;
  if (kpis > 8) block.push({ where: "dashboard", issue: `${kpis} KPIs; keep the 3-6 that matter most.` });
  if (all.filter((x) => x.w.type === "table").length > 2) note.push({ where: "dashboard", issue: "More than two tables; consider charts." });
  const seen = new Map<string, string>();
  for (const { w, where } of all) {
    const key = w.sql.replace(/\s+/g, " ").trim().toLowerCase();
    if (seen.has(key)) block.push({ where, issue: `Same query as ${seen.get(key)}; remove the duplicate.` });
    else seen.set(key, where);
    const r = results.get(w);
    if (!r) continue;
    const out = lintWidget(w, r);
    out.block.forEach((issue) => block.push({ where, issue }));
    out.note.forEach((issue) => note.push({ where, issue }));
  }
  return { block, note };
}
