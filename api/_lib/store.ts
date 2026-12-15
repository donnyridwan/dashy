// Dashy's own storage: saved connections (encrypted), dashboards, build chats.
import { Pool } from "pg";
import crypto from "crypto";

let pool: Pool | null = null;
let ready: Promise<void> | null = null;

export function hasStorage() {
  return Boolean(process.env.DASHY_DATABASE_URL);
}

export function db(): Pool {
  if (!process.env.DASHY_DATABASE_URL) throw new HttpError(503, "DASHY_DATABASE_URL belum diisi di Vercel.");
  if (!pool) {
    const url = new URL(process.env.DASHY_DATABASE_URL);
    for (const k of ["sslmode", "channel_binding", "uselibpqcompat"]) url.searchParams.delete(k);
    pool = new Pool({
      connectionString: url.toString(),
      max: 3,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 8000,
    });
  }
  return pool;
}

export async function init() {
  if (!ready) {
    ready = db()
      .query(`
        create table if not exists dashy_connections (
          id uuid primary key default gen_random_uuid(),
          name text not null,
          kind text not null,
          summary jsonb not null,
          secret text not null,
          created_at timestamptz not null default now()
        );
        create table if not exists dashy_dashboards (
          id uuid primary key default gen_random_uuid(),
          title text not null,
          description text not null default '',
          spec jsonb not null,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now()
        );
        create table if not exists dashy_chats (
          id uuid primary key default gen_random_uuid(),
          dashboard_id uuid references dashy_dashboards(id) on delete set null,
          messages jsonb not null default '[]',
          updated_at timestamptz not null default now()
        );
        alter table dashy_connections add column if not exists suggestions jsonb;
        alter table dashy_connections add column if not exists suggested_at timestamptz;
        alter table dashy_dashboards add column if not exists version int not null default 1;
        create table if not exists dashy_apps (
          id uuid primary key default gen_random_uuid(),
          name text not null,
          created_at timestamptz not null default now()
        );
        alter table dashy_dashboards add column if not exists app_id uuid references dashy_apps(id) on delete cascade;
        insert into dashy_apps (name)
          select 'Dashboard saya' where exists (select 1 from dashy_dashboards where app_id is null)
                                    and not exists (select 1 from dashy_apps);
        update dashy_dashboards set app_id = (select id from dashy_apps order by created_at limit 1) where app_id is null;
        create table if not exists dashy_dashboard_versions (
          id bigserial primary key,
          dashboard_id uuid not null references dashy_dashboards(id) on delete cascade,
          version int not null,
          spec jsonb not null,
          created_at timestamptz not null default now()
        );
        create table if not exists dashy_build_log (
          id bigserial primary key,
          at timestamptz not null default now()
        );
      `)
      .then(() => undefined)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

// ---- secrets (AES-256-GCM, key from DASHY_SECRET) ----
function key(): Buffer {
  const s = process.env.DASHY_SECRET;
  if (!s) throw new HttpError(503, "DASHY_SECRET belum diisi di Vercel.");
  const raw = Buffer.from(s, "base64");
  return raw.length === 32 ? raw : crypto.createHash("sha256").update(s).digest();
}

export function seal(value: unknown): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

export function open<T>(sealed: string): T {
  const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString("utf8"));
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
