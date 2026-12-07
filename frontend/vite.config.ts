import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import kk from "./src/locales/kk.json";

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "locallens-kazakh-metadata",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return html
            .replaceAll("__APP_LOCALE__", kk.meta.locale)
            .replaceAll("__APP_TITLE__", escapeHtml(kk.meta.title))
            .replaceAll("__APP_DESCRIPTION__", escapeHtml(kk.meta.description));
        },
      },
    },
  ],

  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,

    watch: {
      ignored: ["**/src-tauri/**"],
    },

    proxy: {
      "/api": {
        target: "http://127.0.0.1:8001",
        changeOrigin: true,
      },
    },
  },
});