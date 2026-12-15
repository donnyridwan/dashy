// Tells the page whether the server is configured, without revealing any secret.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { hasStorage, init } from "./_lib/store";

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  const env = {
    DASHY_DATABASE_URL: hasStorage(),
    DASHY_SECRET: Boolean(process.env.DASHY_SECRET),
    ANTHROPIC_API_KEY: Boolean(process.env.ANTHROPIC_API_KEY),
  };
  let storage: string | null = null;
  if (env.DASHY_DATABASE_URL) {
    try {
      await init();
    } catch (e) {
      storage = e instanceof Error ? e.message : "Gagal terhubung ke penyimpanan.";
    }
  }
  res.status(200).json({ mode: "live", env, storage_error: storage, ready: Object.values(env).every(Boolean) && !storage });
}
