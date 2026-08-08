import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ["react", "react-dom", "react-router-dom", "@tanstack/react-query", "i18next", "react-i18next"],
    alias: {
      "@shared": path.resolve(__dirname, "../shared"),
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      // Forward /api requests to the backend gateway.
      // When running the CRM dev server standalone, ensure your backend is available at localhost:3000
      // or update this target to point to your actual API gateway endpoint.
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        cookieDomainRewrite: { "*": "" },
      },
    },
  },
});
