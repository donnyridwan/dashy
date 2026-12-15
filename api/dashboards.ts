// Dashboards: list, read one (spec + its build chat), delete.
import { db, HttpError } from "./_lib/store";
import { route, isUuid } from "./_lib/http";

export default route({
  GET: async (req) => {
    if (isUuid(req.query.id)) {
      const r = await db().query("select id, title, description, spec, version, updated_at from dashy_dashboards where id = $1", [req.query.id]);
      if (!r.rowCount) throw new HttpError(404, "Dashboard tidak ditemukan.");
      const chat = await db().query("select id from dashy_chats where dashboard_id = $1 order by updated_at desc limit 1", [req.query.id]);
      return { dashboard: r.rows[0], chat_id: chat.rows[0]?.id ?? null };
    }
    const r = await db().query("select id, title, description, updated_at from dashy_dashboards order by updated_at desc");
    return { dashboards: r.rows };
  },

  // Undo: put back the version saved before the current one (it becomes a new version, so undo is itself undoable).
  POST: async (req) => {
    if (!isUuid(req.query.id) || req.body?.action !== "undo") throw new HttpError(400, "Permintaan tidak valid.");
    const prev = await db().query(
      `select v.spec from dashy_dashboard_versions v join dashy_dashboards d on d.id = v.dashboard_id
        where v.dashboard_id = $1 and v.version < d.version order by v.version desc limit 1`,
      [req.query.id],
    );
    if (!prev.rowCount) throw new HttpError(409, "Tidak ada versi sebelumnya.");
    const spec = prev.rows[0].spec;
    await db().query("update dashy_dashboards set title = $2, description = $3, spec = $4, version = version + 1, updated_at = now() where id = $1", [req.query.id, spec.title, spec.description, spec]);
    await db().query("insert into dashy_dashboard_versions (dashboard_id, version, spec) select id, version, spec from dashy_dashboards where id = $1", [req.query.id]);
    return { ok: true };
  },

  DELETE: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    await db().query("delete from dashy_dashboards where id = $1", [req.query.id]);
    return { ok: true };
  },
});
