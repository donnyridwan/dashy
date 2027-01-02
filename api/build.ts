// Build: a chat with Claude that inspects the user's databases (read-only) and saves dashboards.
// Streams newline-delimited JSON events to the page: text, tool, saved, error, done.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import Anthropic from "@anthropic-ai/sdk";
import { db, init, HttpError } from "./_lib/store";
import { sendError, isUuid } from "./_lib/http";
import { loadConfig, listTables, describeTable, runQuery } from "./_lib/userdb";
import { validateSpec, detailQuery, LIMITS, WIDGET_TYPES, FORMATS, type Widget } from "./_lib/spec";
import { lintSpec } from "./_lib/lint";
import type { QueryResult } from "./_lib/userdb";

const MODEL = "claude-opus-5-5";
const MAX_TURNS = 24;
/** Start no new model call after this long, so the function ends cleanly before Vercel's 300s cut-off. */
const TIME_BUDGET_MS = 200_000;
const LIMIT_PER_DAY = Number(process.env.DASHY_BUILD_LIMIT_PER_DAY || 50);

const client = new Anthropic();

const SYSTEM = `You are Dashy, a data assistant. People connect their own databases (Postgres, Supabase, Neon) and use this chat for two things: asking questions about their data, and building or changing dashboards from it.

Decide which one the message asks for:
- A question ("berapa omzet bulan ini?", "pos mana yang paling boros?", "kenapa turun?", "tabel apa saja yang ada?"): answer it from the data. Look up the schema if you need to, run the queries that answer it, and reply with the answer itself: the number or the short list first, then one or two sentences of context (period covered, comparison, caveat). Do not call save_dashboard for a question. If the answer would make a good widget, you may offer to add it in one short sentence.
- A request to build, add, change or remove something on a dashboard: build it as described below and save it.
- When it is unclear, answer the question and offer the dashboard change instead of guessing.
For answers in chat, use short paragraphs and bullet lists; no Markdown tables or headings. Write amounts in Indonesian style (Rp1,2 jt, 3.412).

How you work:
- Look before you write: use list_tables and describe_table to learn the schema, then test every query with run_query before you save it.
- All access is read-only. Queries must be a single SELECT (or WITH ... SELECT). Aggregate in SQL; never pull raw rows to count them yourself.
- When the dashboard is ready, call save_dashboard with the complete dashboard. Saving replaces the previous version, so always send every section and widget you want to keep.
- If the request is unclear or the data cannot answer it, say so plainly and suggest what the data can show instead.
- Reply in the user's language (usually Indonesian), short and concrete. After building: what you built, from which tables, and any caveat about the data. Do not paste SQL unless asked.

Widget types and the shape their SQL must return. Pick the type that fits the question, and vary them: a dashboard where every chart is a line or a bar is harder to read.
- kpi: one row. First column is the number. An optional second column is a short note shown under it (for example "+4% dari bulan lalu").
- line: a trend over time. First column is the x-axis label (date or month), sorted; each following numeric column is one series (at most 3), named as it should appear in the legend.
- area: same shape as line; use it for volumes and totals over time (revenue, visitors) where the filled area helps. At most 3 series.
- bar: first column is the label (month or category), sorted; following numeric columns are series (at most 3). One series with up to 12 categories renders as a ranked list.
- stacked_bar: same shape as bar with 2-6 series that add up to a meaningful total (revenue per channel per month).
- combo: label, then exactly two numeric columns: the first is drawn as bars on the left axis, the second as a line on the right axis. Use it for a volume and a rate or average that move together (orders and average order value).
- diverging: label and one numeric column that can be positive or negative (net cash flow, profit/loss, change vs last period). Positive bars are green, negative red.
- donut: two columns, label and value; at most 8 rows. Shows shares as one long bar with a legend grid.
- pie: same shape as donut, drawn as a ring with the total in the middle and a legend beside it. Use it for 2-6 shares; use donut for more.
- progress: label, value, and optionally target. Without target, value is read as a percentage 0-100.
- spark: first column is the period (sorted); each following numeric column (2-6) becomes a small card with its latest value, the change from the previous period and a sparkline. Good for a compact set of related trends.
- tracker: one row per day or item (sorted, at most 90): label, status, and an optional note. Status is a short word such as "ok", "selesai", "terlambat", "gagal", "menunggu"; it is colored green/amber/red. Use it for daily status, uptime or deadlines met.
- table: any columns, at most 200 rows, already sorted; column names are shown as headers. Set columns to give each numeric column its own format (a rupiah total is currency_idr, a rank or a count is number); format then only applies to columns you leave out. Keep tables compact: no rows that are mostly zero or that repeat the same label row after row. For a few categories over time use a line or bar chart, or a pivot table with one row per period and one column per category; leave out periods without data instead of padding them with zeros.
format: currency_idr for rupiah amounts, percent for values already in 0-100, number otherwise. For combo and spark, set columns so each numeric column gets its own format.
span: 2 makes a chart take the full row; use it for the main trend chart.
target: optional reference line for line charts (for example a KPI target), otherwise null.

Details on click: viewers can click a point, bar, slice, row or KPI to open a detail popup. It always shows the clicked row's numbers; detail_sql adds the records behind it. Give detail_sql to most widgets whose number stands for many records (KPIs, charts by category or by period, tables of customers or products); leave it "" when there is nothing underneath (a target list, a single computed rate).
- detail_sql is one SELECT listing the underlying records for the clicked item, most relevant first, readable column names, at most 200 rows, no ids the user cannot use.
- Write {{key}} where the clicked label goes. It is passed as a text parameter holding exactly the value of the first column of the widget's own query for that row, so cast or format it: kanal = {{key}}; created_at::date = {{key}}::date; to_char(created_at, 'YYYY-MM') = {{key}}. A date or timestamp label arrives as ISO text such as 2026-11-01T00:00:00.000Z, so compare it with a cast ({{key}}::date or {{key}}::timestamp), never as plain text. Never put quotes around {{key}}.
- For a kpi, detail_sql has no {{key}}: it lists the records behind the number (for example the orders that make up this month's revenue).
- For a table, {{key}} is the first column of the clicked row (for example the customer name or order number), and detail_sql lists that entity's records (the customer's orders).
- Test each detail_sql with run_query first, with {{key}} replaced by a real label in quotes; save_dashboard then runs it once with the first row's label.
Put KPI widgets first in a section; they render as one strip. Give each section a short title and an optional note.

Design brief, so the first version is the one the user keeps:
- Before designing, check data coverage: row counts and the first and last date of the main date column. Set every period to where the data actually is, and state that period in the dashboard description.
- Shape: 3-5 KPIs that answer "how are we doing", one main trend (span 2), then 2-4 supporting charts, and at most one table. No two widgets may show the same thing.
- Titles are plain Indonesian that name the measure; subtitles give the unit and period (for example "Rupiah per bulan, Jun–Nov 2026").
- Every number needs context: compare with the previous period in the KPI note, or a target where one exists.
- save_dashboard runs every query and a quality check on the real results (empty or zero-padded rows, repeated labels, too many slices or bars, duplicates). If it refuses, fix every listed issue and save again; do not argue with the check.`;

const tools: Anthropic.Beta.BetaTool[] = [
  {
    name: "list_tables",
    description: "List tables and views in a connected database, with approximate row counts.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { connection_id: { type: "string", description: "Id of the connection" } },
      required: ["connection_id"],
      additionalProperties: false,
    },
  },
  {
    name: "describe_table",
    description: "Columns and types of one table, plus 5 sample rows.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        connection_id: { type: "string" },
        schema: { type: "string", description: "Schema name, usually public" },
        table: { type: "string" },
      },
      required: ["connection_id", "schema", "table"],
      additionalProperties: false,
    },
  },
  {
    name: "run_query",
    description: "Run one read-only SELECT and get up to 50 rows back. Use it to test every widget query before saving.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { connection_id: { type: "string" }, sql: { type: "string" } },
      required: ["connection_id", "sql"],
      additionalProperties: false,
    },
  },
  {
    name: "save_dashboard",
    description: "Save the complete dashboard. Every widget query is run once before saving; errors come back so you can fix them.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        app_name: {
          type: "string",
          description: "Name for the app this dashboard starts, used only when the dashboard is not already in an app: 1-3 plain Indonesian words naming the business or data domain, e.g. \"Keuangan Pribadi\", \"Toko Online\"",
        },
        description: { type: "string", description: "One sentence: what the dashboard shows and the period" },
        sections: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              note: { type: "string" },
              widgets: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    type: { type: "string", enum: [...WIDGET_TYPES] },
                    title: { type: "string" },
                    subtitle: { type: "string" },
                    connection_id: { type: "string" },
                    sql: { type: "string" },
                    detail_sql: {
                      type: "string",
                      description: "Drill-down query for the detail popup, with {{key}} where the clicked label goes (no key for kpi). Empty string for none.",
                    },
                    format: { type: "string", enum: [...FORMATS] },
                    span: { type: "integer", enum: [1, 2] },
                    target: { type: ["number", "null"] },
                    columns: {
                      type: "array",
                      description: "Format per numeric column for table, combo and spark widgets (for example orders as number and average order value as currency_idr). Empty for other widget types.",
                      items: {
                        type: "object",
                        properties: { name: { type: "string" }, format: { type: "string", enum: [...FORMATS] } },
                        required: ["name", "format"],
                        additionalProperties: false,
                      },
                    },
                  },
                  required: ["type", "title", "subtitle", "connection_id", "sql", "detail_sql", "format", "span", "target", "columns"],
                  additionalProperties: false,
                },
              },
            },
            required: ["title", "note", "widgets"],
            additionalProperties: false,
          },
        },
      },
      required: ["title", "app_name", "description", "sections"],
      additionalProperties: false,
    },
  },
];

const clip = (v: unknown, n = 20000) => {
  const s = JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));
  return s.length > n ? s.slice(0, n) + "…(dipotong)" : s;
};

/**
 * Every assistant tool_use must be answered by a tool_result in the very next user message, or
 * the API rejects the whole chat with a 400. A turn cut short (max_tokens, refusal) can leave a
 * tool_use unanswered; this fills in an error result for each one so the chat stays usable.
 */
function repairToolPairs(messages: Anthropic.Beta.BetaMessageParam[]): Anthropic.Beta.BetaMessageParam[] {
  const out: Anthropic.Beta.BetaMessageParam[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    out.push(m);
    if (m.role !== "assistant" || !Array.isArray(m.content)) continue;
    const ids = m.content.filter((b) => b.type === "tool_use").map((b) => (b as Anthropic.Beta.BetaToolUseBlockParam).id);
    if (!ids.length) continue;
    const next = messages[i + 1];
    const nextBlocks = next?.role === "user" ? (typeof next.content === "string" ? [{ type: "text" as const, text: next.content }] : next.content) : null;
    const answered = new Set((nextBlocks ?? []).filter((b) => b.type === "tool_result").map((b) => (b as Anthropic.Beta.BetaToolResultBlockParam).tool_use_id));
    const missing: Anthropic.Beta.BetaToolResultBlockParam[] = ids
      .filter((id) => !answered.has(id))
      .map((id) => ({ type: "tool_result", tool_use_id: id, content: "Not run: the previous answer was cut off before this tool call finished.", is_error: true }));
    if (!missing.length) continue;
    if (nextBlocks) {
      // tool results go first in the user message that follows
      const results = nextBlocks.filter((b) => b.type === "tool_result");
      const rest = nextBlocks.filter((b) => b.type !== "tool_result");
      out.push({ role: "user", content: [...results, ...missing, ...rest] });
      i++;
    } else out.push({ role: "user", content: missing });
  }
  return out;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Metode tidak didukung." });
  let beat: ReturnType<typeof setInterval> | undefined;
  try {
    await init();
    if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, "ANTHROPIC_API_KEY belum diisi di Vercel.");
    const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 4000) : "";
    if (!message) throw new HttpError(400, "Pesan kosong.");

    const today = await db().query("select count(*)::int as n from dashy_build_log where at > now() - interval '1 day'");
    if (today.rows[0].n >= LIMIT_PER_DAY) {
      throw new HttpError(429, `Batas ${LIMIT_PER_DAY} pesan Build per 24 jam sudah tercapai. Ubah DASHY_BUILD_LIMIT_PER_DAY di Vercel kalau perlu.`);
    }
    await db().query("insert into dashy_build_log default values");

    // load or start the chat
    let chatId: string | null = isUuid(req.body?.chat_id) ? req.body.chat_id : null;
    let dashboardId: string | null = isUuid(req.body?.dashboard_id) ? req.body.dashboard_id : null;
    const appId: string | null = isUuid(req.body?.app_id) ? req.body.app_id : null;
    let history: Anthropic.Beta.BetaMessageParam[] = [];
    if (chatId) {
      const r = await db().query("select messages, dashboard_id from dashy_chats where id = $1", [chatId]);
      if (r.rowCount) {
        history = repairToolPairs(r.rows[0].messages);
        dashboardId = dashboardId || r.rows[0].dashboard_id;
      } else chatId = null;
    }
    if (!chatId) {
      const r = await db().query("insert into dashy_chats (dashboard_id) values ($1) returning id", [dashboardId]);
      chatId = r.rows[0].id as string;
    }

    const conns = await db().query("select id, name, kind, summary from dashy_connections order by created_at");
    // The databases the user picked for this chat are the only ones it can read: the tools,
    // the saved widgets and the context below all go through `known`. None picked means all.
    const picked: string[] = Array.isArray(req.body?.connection_ids) ? req.body.connection_ids.filter((x: unknown) => isUuid(x)) : [];
    const allowed = picked.length ? conns.rows.filter((c) => picked.includes(c.id)) : conns.rows;
    if (picked.length && !allowed.length) throw new HttpError(400, "Sumber data yang dipilih sudah tidak ada. Pilih lagi.");
    const known = new Set<string>(allowed.map((c) => c.id));
    let context = allowed.length
      ? (picked.length ? "Databases available in this chat (the user picked these; no other database can be read here):\n" : "Connected databases:\n") +
        allowed.map((c) => `- ${c.id}: ${c.name} (${c.kind}, database ${c.summary.database})`).join("\n")
      : "No database is connected yet. Ask the user to add one under Koneksi data first.";
    if (req.body?.lang === "en") context += "\n\nThe user's interface is in English: reply in English, and write new dashboard titles, subtitles, notes and the app name in English.";
    if (dashboardId) {
      const d = await db().query("select spec from dashy_dashboards where id = $1", [dashboardId]);
      if (d.rowCount) context += `\n\nThe user is looking at this saved dashboard; changes should update it:\n${clip(d.rows[0].spec, 30000)}`;
    }

    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    const emit = (e: Record<string, unknown>) => res.write(JSON.stringify(e) + "\n");
    emit({ type: "chat", chat_id: chatId });
    const en = req.body?.lang === "en";
    const started = Date.now();
    // A model call can run for a minute or two without output. Some networks (office proxies,
    // antivirus HTTPS scanning) drop a response that goes quiet that long, which the browser
    // reports as "network error". A small line every 10s keeps the stream visibly alive.
    beat = setInterval(() => {
      try {
        res.write('{"type":"ping"}\n');
      } catch {
        /* stream already closed */
      }
    }, 10_000);

    // The top-level system prompt never changes. Context that does change (connections, the open
    // dashboard's spec) is appended as a mid-conversation system message, and only when it differs
    // from the last one in this chat, so the history stays append-only and earlier thinking
    // blocks remain valid for the next turn.
    const messages: Anthropic.Beta.BetaMessageParam[] = [...history, { role: "user", content: message }];
    const lastContext = [...history].reverse().find((m) => m.role === "system");
    const lastContextText = lastContext ? (typeof lastContext.content === "string" ? lastContext.content : (lastContext.content ?? []).map((b) => ("text" in b ? b.text : "")).join("")) : null;
    if (lastContextText !== context) messages.push({ role: "system", content: context });
    // Saved after every tool round, not only at the end, so a dropped connection or a timeout
    // loses no finished steps and "lanjutkan" can pick up from there.
    const save = () => db().query("update dashy_chats set messages = $2, updated_at = now() where id = $1", [chatId, JSON.stringify(repairToolPairs(messages))]);

    const runTool = async (name: string, input: Record<string, string>): Promise<string> => {
      const conn = () => {
        if (!known.has(input.connection_id)) throw new HttpError(400, "This connection is not available in this chat; use one of the listed databases.");
        return loadConfig(input.connection_id);
      };
      switch (name) {
        case "list_tables":
          emit({ type: "tool", label: "Melihat daftar tabel" });
          return clip(await listTables(await conn()));
        case "describe_table":
          emit({ type: "tool", label: `Membaca struktur ${input.table}` });
          return clip(await describeTable(await conn(), input.schema, input.table));
        case "run_query":
          emit({ type: "tool", label: "Menjalankan query baca" });
          return clip(await runQuery(await conn(), input.sql, 50));
        case "save_dashboard": {
          emit({ type: "tool", label: "Menguji dan menyimpan dashboard" });
          const spec = validateSpec(input, known);
          const problems: string[] = [];
          const results = new Map<Widget, QueryResult>();
          for (const [si, s] of spec.sections.entries())
            for (const [wi, w] of s.widgets.entries()) {
              try {
                const r = await runQuery(await loadConfig(w.connection_id), w.sql, LIMITS[w.type] * 2);
                results.set(w, r);
                if (w.detail_sql) {
                  try {
                    const first = r.rows[0]?.[r.columns[0]];
                    const sample = first == null ? null : first instanceof Date ? first.toISOString() : String(first);
                    const q = detailQuery(w, w.type === "kpi" ? null : sample);
                    await runQuery(await loadConfig(w.connection_id), q.sql, 5, q.params);
                  } catch (e) {
                    problems.push(`sections[${si}].widgets[${wi}] "${w.title}" detail_sql: ${e instanceof Error ? e.message : e}`);
                  }
                }
              } catch (e) {
                problems.push(`sections[${si}].widgets[${wi}] "${w.title}": ${e instanceof Error ? e.message : e}`);
              }
            }
          if (problems.length) throw new HttpError(400, "Belum disimpan. Query yang gagal:\n" + problems.join("\n"));
          const quality = lintSpec(spec, results);
          if (quality.block.length) {
            emit({ type: "tool", label: `Pemeriksa kualitas menemukan ${quality.block.length} hal untuk diperbaiki` });
            throw new HttpError(400, "Not saved. Quality check failed on the real query results; fix all of these and save again:\n" + quality.block.map((f) => `- ${f.where}: ${f.issue}`).join("\n"));
          }
          if (dashboardId) {
            // dashboards saved before versioning existed get their current state recorded first, so undo can reach it
            await db().query(
              `insert into dashy_dashboard_versions (dashboard_id, version, spec)
               select id, version, spec from dashy_dashboards d where id = $1
                  and not exists (select 1 from dashy_dashboard_versions v where v.dashboard_id = d.id)`,
              [dashboardId],
            );
            await db().query("update dashy_dashboards set title = $2, description = $3, spec = $4, version = version + 1, updated_at = now() where id = $1", [dashboardId, spec.title, spec.description, spec]);
          } else {
            // a new app exists only once its first dashboard is saved; Claude names it, the user can rename it
            const appName = String((input as { app_name?: unknown }).app_name ?? "").trim().slice(0, 60) || spec.title;
            const app = (appId && (await db().query("select id from dashy_apps where id = $1", [appId])).rows[0]?.id)
              ?? (await db().query("insert into dashy_apps (name) values ($1) returning id", [appName])).rows[0].id;
            const r = await db().query("insert into dashy_dashboards (title, description, spec, app_id) values ($1, $2, $3, $4) returning id", [spec.title, spec.description, spec, app]);
            dashboardId = r.rows[0].id as string;
            await db().query("update dashy_chats set dashboard_id = $2 where id = $1", [chatId, dashboardId]);
          }
          await db().query("insert into dashy_dashboard_versions (dashboard_id, version, spec) select id, version, spec from dashy_dashboards where id = $1", [dashboardId]);
          emit({ type: "saved", dashboard_id: dashboardId });
          return `Tersimpan sebagai dashboard ${dashboardId}.` + (quality.note.length ? "\nNotes from the quality check (not blocking):\n" + quality.note.map((f) => `- ${f.where}: ${f.issue}`).join("\n") : "");
        }
        default:
          throw new HttpError(400, `Tool ${name} tidak dikenal.`);
      }
    };

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      if (turn > 0 && Date.now() - started > TIME_BUDGET_MS) {
        emit({
          type: "error",
          message: en
            ? 'Paused before the server time limit. Progress is saved; send "continue" to pick up where it stopped.'
            : 'Dijeda karena mendekati batas waktu server. Progres sudah tersimpan; kirim "lanjutkan" untuk meneruskan.',
        });
        break;
      }
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01", "thinking-binding-controls-2026-08-01"],
        fallbacks: "default",
        // Chats saved before the context moved out of the system prompt can't pass the
        // history check; drop their stale thinking instead of failing the request.
        thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
        output_config: { effort: "high" },
        cache_control: { type: "ephemeral" },
        system: SYSTEM,
        tools,
        messages,
      });
      messages.push({ role: "assistant", content: response.content });

      for (const block of response.content) if (block.type === "text" && block.text.trim()) emit({ type: "text", text: block.text });

      if (response.stop_reason === "refusal") {
        emit({ type: "error", message: "Permintaan ini ditolak oleh filter keamanan model. Coba ubah kalimatnya." });
        break;
      }
      if (response.stop_reason === "max_tokens") {
        emit({ type: "error", message: "Jawaban terpotong karena terlalu panjang. Coba minta dashboard yang lebih kecil." });
        break;
      }
      if (response.stop_reason === "pause_turn") continue;
      const calls = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (response.stop_reason !== "tool_use" || !calls.length) break;

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        try {
          results.push({ type: "tool_result", tool_use_id: call.id, content: await runTool(call.name, call.input as Record<string, string>) });
        } catch (e) {
          results.push({ type: "tool_result", tool_use_id: call.id, content: e instanceof Error ? e.message : String(e), is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
      await save();
      if (turn === MAX_TURNS - 1) emit({ type: "error", message: "Build berhenti setelah terlalu banyak langkah. Kirim pesan lagi untuk melanjutkan." });
    }

    await save();
    clearInterval(beat);
    emit({ type: "done", dashboard_id: dashboardId });
    res.end();
  } catch (e) {
    clearInterval(beat);
    if (res.headersSent) {
      const msg = e instanceof Anthropic.AuthenticationError
        ? "ANTHROPIC_API_KEY ditolak. Periksa key di Vercel."
        : e instanceof Anthropic.RateLimitError
          ? "Kena batas pemakaian Claude API. Coba lagi sebentar lagi."
          : e instanceof Error ? e.message : "Terjadi kesalahan.";
      res.write(JSON.stringify({ type: "error", message: msg }) + "\n");
      // the error above already explains what happened; "done" tells the page the stream ended on purpose
      res.write(JSON.stringify({ type: "done", dashboard_id: null }) + "\n");
      return res.end();
    }
    sendError(res, e);
  }
}
