import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// TODO: Update the base path if serving under a sub-path (e.g., "/leads/")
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
      // Proxy API calls to the gateway in dev — avoids CORS
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        cookieDomainRewrite: { "*": "" },
      },
    },
  },
});
