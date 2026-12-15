// Data for one widget. Runs only the SQL stored in the dashboard, never SQL sent by the browser.
import { db, HttpError } from "./_lib/store";
import { route, isUuid } from "./_lib/http";
import { loadConfig, runQuery } from "./_lib/userdb";
import { LIMITS, type Spec } from "./_lib/spec";

export default route({
  GET: async (req, res) => {
    if (!isUuid(req.query.d)) throw new HttpError(400, "d tidak valid.");
    const [s, w] = String(req.query.w || "").split(".").map(Number);
    const r = await db().query("select spec from dashy_dashboards where id = $1", [req.query.d]);
    if (!r.rowCount) throw new HttpError(404, "Dashboard tidak ditemukan.");
    const widget = (r.rows[0].spec as Spec).sections[s]?.widgets[w];
    if (!widget) throw new HttpError(404, "Widget tidak ditemukan.");
    const data = await runQuery(await loadConfig(widget.connection_id), widget.sql, LIMITS[widget.type]);
    res.setHeader("Cache-Control", "no-store");
    return data;
  },
});
