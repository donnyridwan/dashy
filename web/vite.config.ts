import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Builds into the repo root: index.html + assets/ next to api/, served as-is by
// Vercel (live mode) and GitHub Pages (demo mode).
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  build: { outDir: "../", emptyOutDir: false, assetsDir: "assets", chunkSizeWarningLimit: 2000 },
  server: { proxy: { "/api": "https://dashy-eight-sepia.vercel.app" } },
})
