import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Static site. src/data/site.json is produced by eval/export.py and imported at build time.
// No model calls and no keys at run time.
export default defineConfig({
  plugins: [react()],
  server: { port: 6000, strictPort: true },
  preview: { port: 6000, strictPort: true },
  // The page data is one JSON file (about 170 KB gzipped) bundled with the app.
  build: { chunkSizeWarningLimit: 1200 },
});
