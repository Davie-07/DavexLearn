import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "..",
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "form-tools": ["@hookform/resolvers", "react-hook-form"],
          icons: ["lucide-react"],
          validation: ["zod"],
        },
      },
    },
  },
});
