// Apps group dashboards in the sidebar: list, create, rename, delete (deleting an app deletes its dashboards).
import { db, HttpError } from "./_lib/store";
import { route, str, isUuid } from "./_lib/http";

export default route({
  GET: async () => {
    const r = await db().query("select id, name, created_at from dashy_apps order by created_at");
    return { apps: r.rows };
  },
  POST: async (req) => {
    const r = await db().query("insert into dashy_apps (name) values ($1) returning id, name, created_at", [str(req.body?.name, "Nama app", 80)]);
    return { app: r.rows[0] };
  },
  PUT: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    const r = await db().query("update dashy_apps set name = $2 where id = $1 returning id, name", [req.query.id, str(req.body?.name, "Nama app", 80)]);
    if (!r.rowCount) throw new HttpError(404, "App tidak ditemukan.");
    return { app: r.rows[0] };
  },
  DELETE: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    await db().query("delete from dashy_apps where id = $1", [req.query.id]);
    return { ok: true };
  },
});
