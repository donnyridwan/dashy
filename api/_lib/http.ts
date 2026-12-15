import type { VercelRequest, VercelResponse } from "@vercel/node";
import { HttpError, init } from "./store";

type Handler = (req: VercelRequest, res: VercelResponse) => Promise<unknown>;

/** JSON endpoint wrapper: initialises storage, turns thrown errors into JSON responses. */
export function route(handlers: Partial<Record<string, Handler>>) {
  return async (req: VercelRequest, res: VercelResponse) => {
    const h = handlers[req.method || "GET"];
    if (!h) return res.status(405).json({ error: "Metode tidak didukung." });
    try {
      await init();
      const out = await h(req, res);
      if (!res.headersSent) res.status(200).json(out ?? { ok: true });
    } catch (e) {
      sendError(res, e);
    }
  };
}

export function sendError(res: VercelResponse, e: unknown) {
  const status = e instanceof HttpError ? e.status : 500;
  const message = e instanceof Error ? e.message : "Terjadi kesalahan.";
  if (status === 500) console.error(e);
  if (!res.headersSent) res.status(status).json({ error: message });
}

export function str(v: unknown, name: string, max = 500): string {
  if (typeof v !== "string" || !v.trim()) throw new HttpError(400, `${name} wajib diisi.`);
  return v.trim().slice(0, max);
}

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
}
