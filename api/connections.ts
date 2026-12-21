// Data connections: list, test + save (password encrypted), delete.
import { db, seal, HttpError } from "./_lib/store";
import { route, str, isUuid } from "./_lib/http";
import { testConnection, listTables, loadConfig, type ConnConfig } from "./_lib/userdb";

const KINDS = ["postgres", "supabase", "neon"];

// Supabase's direct host (db.<ref>.supabase.co) resolves to IPv6 only, which Vercel can't reach.
// The Session pooler takes the same password on IPv4, at aws-N-<region>.pooler.supabase.com with
// user postgres.<ref>; the region isn't in the direct string, so every candidate is tried at once.
const SUPABASE_DIRECT = /^db\.([a-z0-9]{20})\.supabase\.co$/i;
const SUPABASE_REGIONS = [
  "ap-southeast-1", "ap-southeast-2", "ap-northeast-1", "ap-northeast-2", "ap-south-1",
  "us-east-1", "us-east-2", "us-west-1", "us-west-2", "ca-central-1", "sa-east-1",
  "eu-west-1", "eu-west-2", "eu-west-3", "eu-central-1", "eu-central-2", "eu-north-1",
];

async function viaSupabasePooler(cfg: ConnConfig, ref: string, en: boolean) {
  const user = cfg.user.includes(".") ? cfg.user : `${cfg.user || "postgres"}.${ref}`;
  const candidates = SUPABASE_REGIONS.flatMap((r) => ["aws-0", "aws-1"].map((p) => `${p}-${r}.pooler.supabase.com`));
  const errors: string[] = [];
  try {
    return await Promise.any(
      candidates.map(async (host) => {
        const c: ConnConfig = { ...cfg, host, port: 5432, user, ssl: cfg.ssl === "off" ? "no-verify" : cfg.ssl };
        try {
          return { cfg: c, info: await testConnection(c) };
        } catch (e) {
          errors.push(e instanceof Error ? e.message : String(e));
          throw e;
        }
      }),
    );
  } catch {
    if (errors.some((m) => /password authentication failed/i.test(m)))
      throw new HttpError(400, en ? "Wrong password for this Supabase database." : "Password database Supabase ini salah.");
    throw new HttpError(
      400,
      en
        ? "Supabase's direct address is IPv6 only and its Session pooler could not be found. In Supabase, open Connect, copy the Session pooler string and paste it here."
        : "Alamat langsung Supabase hanya IPv6, dan Session pooler-nya tidak ketemu. Di Supabase, buka Connect, salin string Session pooler, lalu tempel di sini.",
    );
  }
}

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
    const en = b.lang === "en";
    const warnings: string[] = [];
    let info;
    const direct = cfg.host.match(SUPABASE_DIRECT);
    if (direct) {
      const found = await viaSupabasePooler(cfg, direct[1].toLowerCase(), en);
      Object.assign(cfg, found.cfg);
      info = found.info;
      warnings.push(en ? `Connected through Supabase's Session pooler (${cfg.host}).` : `Tersambung lewat Session pooler Supabase (${cfg.host}).`);
    } else {
      try {
        info = await testConnection(cfg);
      } catch (e) {
        throw new HttpError(400, `${en ? "Could not connect" : "Tidak bisa terhubung"}: ${e instanceof Error ? e.message : e}`);
      }
    }
    const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 80) : `${kind} · ${cfg.database}`;
    const summary = { host: cfg.host, port: cfg.port, database: cfg.database, user: cfg.user, ssl: cfg.ssl };
    const r = await db().query(
      "insert into dashy_connections (name, kind, summary, secret) values ($1, $2, $3, $4) returning id, name, kind, summary, created_at",
      [name, kind, summary, seal(cfg)],
    );
    if (info.superuser) warnings.push(en ? "This user is a superuser. A dedicated read-only user is safer." : "User ini superuser. Lebih aman pakai user khusus read-only.");
    else if (info.can_create) warnings.push(en ? "This user can create objects in the database. A read-only user is safer." : "User ini bisa membuat objek di database. Lebih aman pakai user read-only.");
    return { connection: r.rows[0], warnings };
  },

  // Rename: only Dashy's own label for the connection; the database itself is untouched.
  PATCH: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    const name = str(req.body?.name, "Nama", 80);
    const r = await db().query("update dashy_connections set name = $2 where id = $1 returning id, name, kind, summary, created_at", [req.query.id, name]);
    if (!r.rowCount) throw new HttpError(404, "Koneksi tidak ditemukan.");
    return { connection: r.rows[0] };
  },

  DELETE: async (req) => {
    if (!isUuid(req.query.id)) throw new HttpError(400, "id tidak valid.");
    await db().query("delete from dashy_connections where id = $1", [req.query.id]);
    return { ok: true };
  },
});
