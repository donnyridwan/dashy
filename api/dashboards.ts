// Dashboards: list, read one (spec + its build chat), delete.
import { db, HttpError } from "./_lib/store";
import { route, isUuid, str } from "./_lib/http";

export default route({
  GET: async (req) => {
    if (isUuid(req.query.id)) {
      const r = await db().query(
        `select d.id, d.app_id, a.name as app_name, d.title, d.description, d.spec, d.version, d.updated_at
           from dashy_dashboards d left join dashy_apps a on a.id = d.app_id where d.id = $1`,
        [req.query.id],
      );
      if (!r.rowCount) throw new HttpError(404, "Dashboard tidak ditemukan.");
      const chat = await db().query("select id from dashy_chats where dashboard_id = $1 order by updated_at desc limit 1", [req.query.id]);
      return { dashboard: r.rows[0], chat_id: chat.rows[0]?.id ?? null };
    }
    // dashboards from before apps existed go into the first app
    const orphans = await db().query("select count(*)::int as n from dashy_dashboards where app_id is null");
    if (orphans.rows[0].n) {
      const first = (await db().query("select id from dashy_apps order by created_at limit 1")).rows[0]?.id
        ?? (await db().query("insert into dashy_apps (name) values ('Dashboard saya') returning id")).rows[0].id;
      await db().query("update dashy_dashboards set app_id = $1 where app_id is null", [first]);
    }
    const apps = await db().query("select id, name from dashy_apps order by created_at");
    const r = await db().query("select id, app_id, title, description, updated_at from dashy_dashboards order by created_at");
    return { apps: apps.rows, dashboards: r.rows };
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

  // Rename
  PATCH: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    const title = str(req.body?.title, "Nama", 120);
    await db().query(
      "update dashy_dashboards set title = $2, spec = jsonb_set(spec, '{title}', to_jsonb($2::text)), updated_at = now() where id = $1",
      [req.query.id, title],
    );
    return { ok: true };
  },

  DELETE: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    await db().query("delete from dashy_dashboards where id = $1", [req.query.id]);
    return { ok: true };
  },
});
