import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const worker = `http://127.0.0.1:${process.env.SHORTWAVE_WORKER_PORT ?? "8787"}`;

export default defineConfig({
  appType: "mpa",
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    strictPort: true,
    proxy: {
      "^/api(?:/|\\?|$)": worker,
      // Reserve Vite's own modules and asset paths. Let the Worker handle malformed codes too.
      "^/(?!$|\\?|index\\.html(?:\\?|$)|@vite/|@id/|@fs/|@react-refresh(?:\\?|$)|src/|assets/|node_modules/)": worker,
    },
  },
});
