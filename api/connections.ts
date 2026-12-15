// Data connections: list, test + save (password encrypted), delete.
import { db, seal, HttpError } from "./_lib/store";
import { route, str, isUuid } from "./_lib/http";
import { testConnection, listTables, loadConfig, type ConnConfig } from "./_lib/userdb";

const KINDS = ["postgres", "supabase", "neon"];

export default route({
  GET: async (req) => {
    if (isUuid(req.query.id) && req.query.tables) {
      return { tables: await listTables(await loadConfig(req.query.id)) };
    }
    const r = await db().query("select id, name, kind, summary, created_at from dashy_connections order by created_at");
    return { connections: r.rows };
  },

  POST: async (req) => {
    const b = req.body || {};
    const kind = KINDS.includes(b.kind) ? b.kind : "postgres";
    const cfg: ConnConfig = {
      host: str(b.host, "Host", 255),
      port: Number(b.port) || 5432,
      database: str(b.database, "Database", 120),
      user: str(b.user, "User", 120),
      password: typeof b.password === "string" ? b.password : "",
      ssl: b.ssl === "off" ? "off" : b.ssl === "verify" ? "verify" : "no-verify",
    };
    let info;
    try {
      info = await testConnection(cfg);
    } catch (e) {
      throw new HttpError(400, `Tidak bisa terhubung: ${e instanceof Error ? e.message : e}`);
    }
    const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 80) : `${kind} · ${cfg.database}`;
    const summary = { host: cfg.host, port: cfg.port, database: cfg.database, user: cfg.user, ssl: cfg.ssl };
    const r = await db().query(
      "insert into dashy_connections (name, kind, summary, secret) values ($1, $2, $3, $4) returning id, name, kind, summary, created_at",
      [name, kind, summary, seal(cfg)],
    );
    const warnings: string[] = [];
    if (info.superuser) warnings.push("User ini superuser. Lebih aman pakai user khusus read-only.");
    else if (info.can_create) warnings.push("User ini bisa membuat objek di database. Lebih aman pakai user read-only.");
    return { connection: r.rows[0], warnings };
  },

  DELETE: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    await db().query("delete from dashy_connections where id = $1", [req.query.id]);
    return { ok: true };
  },
});
