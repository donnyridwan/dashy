// Data for one widget. Runs only the SQL stored in the dashboard, never SQL sent by the browser.
// With detail=1 it runs the widget's drill-down query instead; the clicked label is bound as a
// query parameter, so it never becomes part of the SQL text.
import { db, HttpError } from "./_lib/store";
import { route, isUuid } from "./_lib/http";
import { loadConfig, runQuery } from "./_lib/userdb";
import { LIMITS, DETAIL_LIMIT, detailQuery, type Spec } from "./_lib/spec";

export default route({
  GET: async (req, res) => {
    if (!isUuid(req.query.d)) throw new HttpError(400, "d tidak valid.");
    const [s, w] = String(req.query.w || "").split(".").map(Number);
    const r = await db().query("select spec from dashy_dashboards where id = $1", [req.query.d]);
    if (!r.rowCount) throw new HttpError(404, "Dashboard tidak ditemukan.");
    const widget = (r.rows[0].spec as Spec).sections[s]?.widgets[w];
    if (!widget) throw new HttpError(404, "Widget tidak ditemukan.");
    res.setHeader("Cache-Control", "no-store");
    if (req.query.detail) {
      if (!widget.detail_sql) throw new HttpError(404, "Widget ini belum punya rincian.");
      const key = typeof req.query.key === "string" ? req.query.key.slice(0, 500) : null;
      const q = detailQuery(widget, key);
      return runQuery(await loadConfig(widget.connection_id), q.sql, DETAIL_LIMIT, q.params);
    }
    return runQuery(await loadConfig(widget.connection_id), widget.sql, LIMITS[widget.type]);
  },
});
