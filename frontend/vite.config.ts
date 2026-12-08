import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const worker = `http://127.0.0.1:${process.env.SHORTWAVE_WORKER_PORT ?? "8787"}`;

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    strictPort: true,
    proxy: {
      "^/api(?:/|\\?|$)": worker,
      "^/[A-Za-z0-9]{6}(?:\\?|$)": worker,
      "^/probe-destination(?:\\?|$)": worker,
    },
  },
});
