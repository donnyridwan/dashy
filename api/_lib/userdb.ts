// Read-only access to the user's own databases.
import { Client } from "pg";
import { db, open, HttpError } from "./store";

export type ConnConfig = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl: "verify" | "no-verify" | "off";
};

export type QueryResult = { columns: string[]; rows: Record<string, unknown>[]; truncated: boolean };

const HIDDEN_SCHEMAS = [
  "pg_catalog", "information_schema", "pg_toast", "auth", "storage", "realtime", "_realtime",
  "supabase_functions", "supabase_migrations", "extensions", "graphql", "graphql_public",
  "pgsodium", "pgsodium_masks", "vault", "net", "cron", "pgbouncer", "_analytics",
];

export async function loadConfig(connectionId: string): Promise<ConnConfig> {
  const r = await db().query("select secret from dashy_connections where id = $1", [connectionId]);
  if (!r.rowCount) throw new HttpError(404, `Koneksi ${connectionId} tidak ditemukan.`);
  return open<ConnConfig>(r.rows[0].secret);
}

async function withClient<T>(cfg: ConnConfig, fn: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    ssl: cfg.ssl === "off" ? false : { rejectUnauthorized: cfg.ssl === "verify" },
    connectionTimeoutMillis: 8000,
    application_name: "dashy",
  });
  await client.connect();
  try {
    await client.query("begin read only");
    await client.query("set local statement_timeout = 15000");
    const out = await fn(client);
    await client.query("rollback");
    return out;
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Only one SELECT / WITH statement; anything that writes fails anyway inside the read-only transaction. */
export function checkSql(sql: string): string {
  const cleaned = sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .trim()
    .replace(/;\s*$/, "");
  if (!/^(select|with)\b/i.test(cleaned)) throw new HttpError(400, "Hanya query SELECT (atau WITH … SELECT) yang diizinkan.");
  if (cleaned.includes(";")) throw new HttpError(400, "Hanya satu statement per query.");
  return cleaned;
}

export async function runQuery(cfg: ConnConfig, sql: string, limit: number, params: unknown[] = []): Promise<QueryResult> {
  const safe = checkSql(sql);
  return withClient(cfg, async (c) => {
    const r = await c.query(`select * from (${safe}) as dashy_q limit ${limit + 1}`, params);
    return {
      columns: r.fields.map((f) => f.name),
      rows: r.rows.slice(0, limit),
      truncated: r.rows.length > limit,
    };
  });
}

export async function testConnection(cfg: ConnConfig) {
  return withClient(cfg, async (c) => {
    const r = await c.query(`
      select current_database() as database, current_user as "user", version() as version,
             (select rolsuper from pg_roles where rolname = current_user) as superuser,
             has_database_privilege(current_user, current_database(), 'CREATE') as can_create`);
    return r.rows[0] as { database: string; user: string; version: string; superuser: boolean; can_create: boolean };
  });
}

export async function listTables(cfg: ConnConfig) {
  return withClient(cfg, async (c) => {
    const r = await c.query(
      `select t.table_schema as schema, t.table_name as table, t.table_type as type,
              coalesce((select c.reltuples::bigint from pg_class c join pg_namespace n on n.oid = c.relnamespace
                        where n.nspname = t.table_schema and c.relname = t.table_name), 0) as approx_rows
         from information_schema.tables t
        where not (t.table_schema = any($1))
        order by 1, 2
        limit 400`,
      [HIDDEN_SCHEMAS],
    );
    return r.rows;
  });
}

export async function describeTable(cfg: ConnConfig, schema: string, table: string) {
  return withClient(cfg, async (c) => {
    const cols = await c.query(
      `select column_name as name, data_type as type, is_nullable = 'YES' as nullable
         from information_schema.columns where table_schema = $1 and table_name = $2
        order by ordinal_position`,
      [schema, table],
    );
    if (!cols.rowCount) throw new HttpError(404, `Tabel ${schema}.${table} tidak ditemukan.`);
    const q = (s: string) => '"' + s.replace(/"/g, '""') + '"';
    const sample = await c.query(`select * from ${q(schema)}.${q(table)} limit 5`);
    return { columns: cols.rows, sample: sample.rows };
  });
}

/** Compact text overview of tables and columns (names and types only, no row data). */
export async function schemaOverview(cfg: ConnConfig): Promise<string> {
  return withClient(cfg, async (c) => {
    const r = await c.query(
      `select t.table_schema as schema, t.table_name as table,
              coalesce((select c.reltuples::bigint from pg_class c join pg_namespace n on n.oid = c.relnamespace
                        where n.nspname = t.table_schema and c.relname = t.table_name), 0) as approx_rows,
              (select string_agg(col.column_name || ' ' || col.data_type, ', ' order by col.ordinal_position)
                 from (select * from information_schema.columns k
                        where k.table_schema = t.table_schema and k.table_name = t.table_name
                        order by k.ordinal_position limit 40) col) as columns
         from information_schema.tables t
        where not (t.table_schema = any($1))
        order by approx_rows desc nulls last, 1, 2
        limit 80`,
      [HIDDEN_SCHEMAS],
    );
    return r.rows
      .map((t) => `${t.schema}.${t.table} (~${Math.max(0, Number(t.approx_rows))} baris): ${t.columns ?? ""}`)
      .join("\n");
  });
}
