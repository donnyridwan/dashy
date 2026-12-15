// Dashboards: list, read one (spec + its build chat), delete.
import { db, HttpError } from "./_lib/store";
import { route, isUuid } from "./_lib/http";

export default route({
  GET: async (req) => {
    if (isUuid(req.query.id)) {
      const r = await db().query("select id, title, description, spec, updated_at from dashy_dashboards where id = $1", [req.query.id]);
      if (!r.rowCount) throw new HttpError(404, "Dashboard tidak ditemukan.");
      const chat = await db().query("select id from dashy_chats where dashboard_id = $1 order by updated_at desc limit 1", [req.query.id]);
      return { dashboard: r.rows[0], chat_id: chat.rows[0]?.id ?? null };
    }
    const r = await db().query("select id, title, description, updated_at from dashy_dashboards order by updated_at desc");
    return { dashboards: r.rows };
  },

  DELETE: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    await db().query("delete from dashy_dashboards where id = $1", [req.query.id]);
    return { ok: true };
  },
});
