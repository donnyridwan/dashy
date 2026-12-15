// Dashboard suggestions grounded in each connected database's schema.
// Generated once per connection by Claude from table and column names (never row data), then cached.
import Anthropic from "@anthropic-ai/sdk";
import { db, HttpError } from "./_lib/store";
import { route, isUuid } from "./_lib/http";
import { loadConfig, schemaOverview } from "./_lib/userdb";

const MODEL = "claude-opus-5-5";
const FRESH_DAYS = 7;
const client = new Anthropic();

type Suggestion = { label: string; prompt: string };
type Suggestions = { new: Suggestion[]; add: Suggestion[] };

const item = {
  type: "object",
  properties: {
    label: { type: "string", description: "Short button text in Indonesian, at most 45 characters" },
    prompt: { type: "string", description: "Full instruction in Indonesian for the dashboard builder, naming the tables and columns to use" },
  },
  required: ["label", "prompt"],
  additionalProperties: false,
};
const schema = {
  type: "object",
  properties: { new: { type: "array", items: item }, add: { type: "array", items: item } },
  required: ["new", "add"],
  additionalProperties: false,
};

async function generate(id: string, name: string): Promise<Suggestions> {
  const overview = await schemaOverview(await loadConfig(id));
  if (!overview.trim()) return { new: [], add: [] };
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    messages: [
      {
        role: "user",
        content: `Dashy builds dashboards from a user's own database. Below are the tables and columns of the database "${name}" (names and types only).

${overview}

Suggest what is worth looking at in this data:
- "new": 3 dashboards to build from scratch.
- "add": 3 single cards (a KPI, a chart or a table) that would be a useful addition to an existing dashboard on this data.
Use only tables and columns listed above, prefer tables with many rows, and skip technical tables (migrations, logs of the app itself, sessions). Each label is short, concrete Indonesian a manager would understand, for example "Tren order per bulan". Each prompt is a complete Indonesian instruction that names the tables, columns, period and chart types to use.`,
      },
    ],
  });
  if (response.stop_reason === "refusal") throw new HttpError(502, "Saran tidak bisa dibuat untuk database ini.");
  const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")?.text ?? "";
  const parsed = JSON.parse(text) as Suggestions;
  const clean = (xs: Suggestion[]) =>
    (Array.isArray(xs) ? xs : []).slice(0, 4).map((x) => ({ label: String(x.label).slice(0, 60), prompt: String(x.prompt).slice(0, 1000) }));
  return { new: clean(parsed.new), add: clean(parsed.add) };
}

export default route({
  GET: async (req) => {
    const only = isUuid(req.query.conn) ? req.query.conn : null;
    const refresh = req.query.refresh === "1";
    const r = await db().query(
      `select id, name, suggestions, suggested_at > now() - interval '${FRESH_DAYS} days' as fresh,
              suggested_at > now() - interval '1 hour' as recent
         from dashy_connections ${only ? "where id = $1" : ""} order by created_at`,
      only ? [only] : [],
    );
    const out = [];
    for (const c of r.rows) {
      let s: Suggestions | null = c.suggestions;
      const stale = !s || !c.fresh || (refresh && !c.recent);
      if (stale && process.env.ANTHROPIC_API_KEY) {
        try {
          await db().query("insert into dashy_build_log default values");
          s = await generate(c.id, c.name);
          await db().query("update dashy_connections set suggestions = $2, suggested_at = now() where id = $1", [c.id, s]);
        } catch (e) {
          console.error("suggest", c.id, e);
        }
      }
      out.push({ id: c.id, name: c.name, new: s?.new ?? [], add: s?.add ?? [] });
    }
    return { connections: out };
  },
});
