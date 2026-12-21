// Dashboard spec: what Claude saves and what the page renders.
import { HttpError } from "./store";

export const WIDGET_TYPES = ["kpi", "line", "area", "bar", "stacked_bar", "combo", "diverging", "donut", "pie", "progress", "spark", "tracker", "table"] as const;
export const FORMATS = ["number", "currency_idr", "percent"] as const;

export type Widget = {
  type: (typeof WIDGET_TYPES)[number];
  title: string;
  subtitle: string;
  connection_id: string;
  sql: string;
  /** Optional drill-down: lists the records behind one clicked item; {{key}} is the clicked label. */
  detail_sql: string;
  format: (typeof FORMATS)[number];
  span: 1 | 2;
  target: number | null;
  columns: { name: string; format: (typeof FORMATS)[number] }[];
};

export type Spec = { title: string; description: string; sections: { title: string; note: string; widgets: Widget[] }[] };

/** Row limits per widget type when fetching data. */
export const LIMITS: Record<Widget["type"], number> = {
  kpi: 1, line: 400, area: 400, bar: 60, stacked_bar: 60, combo: 60, diverging: 60, donut: 12, pie: 12, progress: 20, spark: 400, tracker: 120, table: 200,
};
export const DETAIL_LIMIT = 200;

/** detail_sql with {{key}} bound as $1 (text). Without {{key}} the query runs as is. */
export function detailQuery(w: Pick<Widget, "detail_sql">, key: string | null): { sql: string; params: unknown[] } {
  const uses = /\{\{\s*key\s*\}\}/.test(w.detail_sql);
  if (!uses) return { sql: w.detail_sql, params: [] };
  if (key == null) throw new HttpError(400, "Pilih satu data untuk melihat rinciannya.");
  return { sql: w.detail_sql.replace(/\{\{\s*key\s*\}\}/g, () => "$1"), params: [key] };
}

export function validateSpec(input: unknown, knownConnections: Set<string>): Spec {
  const o = input as Partial<Spec>;
  if (!o || typeof o.title !== "string" || !o.title.trim()) throw new HttpError(400, "title wajib diisi.");
  if (!Array.isArray(o.sections) || !o.sections.length) throw new HttpError(400, "sections minimal satu.");
  const sections = o.sections.map((s, si) => {
    if (!s || typeof s.title !== "string") throw new HttpError(400, `sections[${si}].title wajib diisi.`);
    if (!Array.isArray(s.widgets) || !s.widgets.length) throw new HttpError(400, `sections[${si}].widgets minimal satu.`);
    const widgets = s.widgets.map((w, wi) => {
      const at = `sections[${si}].widgets[${wi}]`;
      if (!WIDGET_TYPES.includes(w?.type)) throw new HttpError(400, `${at}.type harus salah satu dari ${WIDGET_TYPES.join(", ")}.`);
      if (!knownConnections.has(w.connection_id)) throw new HttpError(400, `${at}.connection_id tidak dikenal.`);
      if (typeof w.sql !== "string" || !w.sql.trim()) throw new HttpError(400, `${at}.sql wajib diisi.`);
      return {
        type: w.type,
        title: String(w.title || "").slice(0, 120),
        subtitle: String(w.subtitle || "").slice(0, 200),
        connection_id: w.connection_id,
        sql: w.sql.trim(),
        detail_sql: typeof w.detail_sql === "string" ? w.detail_sql.trim().slice(0, 6000) : "",
        format: FORMATS.includes(w.format) ? w.format : "number",
        span: w.span === 2 ? 2 : 1,
        target: typeof w.target === "number" && Number.isFinite(w.target) ? w.target : null,
        columns: (Array.isArray(w.columns) ? w.columns : [])
          .filter((c) => c && typeof c.name === "string")
          .slice(0, 30)
          .map((c) => ({ name: c.name.slice(0, 120), format: FORMATS.includes(c.format) ? c.format : "number" })),
      } satisfies Widget;
    });
    return { title: s.title.slice(0, 120), note: String(s.note || "").slice(0, 200), widgets };
  });
  return { title: o.title.trim().slice(0, 120), description: String(o.description || "").slice(0, 400), sections };
}
