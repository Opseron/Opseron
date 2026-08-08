import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [
    react(),
  ],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: [],
  },
  resolve: {
    dedupe: ["react", "react-dom", "react-router-dom", "@tanstack/react-query", "i18next", "react-i18next"],
    alias: {
      "@shared":        path.resolve(__dirname, "../shared"),
      "@":              path.resolve(__dirname, "./src"),
      "@workspace/api-client-react": path.resolve(__dirname, "../../lib/api-client-react/src/index.ts"),
      "@leads":         path.resolve(__dirname, "../leads/src"),
      "@presales":      path.resolve(__dirname, "../presales/src"),
      "@vendors":       path.resolve(__dirname, "../vendors/src"),
      "@quotations":    path.resolve(__dirname, "../quotations/src"),
      "@projects":      path.resolve(__dirname, "../projects/src"),
      "@tickets":       path.resolve(__dirname, "../tickets/src"),
      "@knowledge":     path.resolve(__dirname, "../knowledge/src"),
      "@notifications": path.resolve(__dirname, "../notifications/src"),
      "@collaboration": path.resolve(__dirname, "../collaboration/src"),
      "@auth-fe":       path.resolve(__dirname, "../auth/src"),
      "@finance-fe":    path.resolve(__dirname, "../finance/src"),
      "@hr-fe":         path.resolve(__dirname, "../hr/src"),
      "@procurement-fe": path.resolve(__dirname, "../procurement/src"),
      "@crm-fe":        path.resolve(__dirname, "../crm/src"),
      "@marketing-fe":  path.resolve(__dirname, "../marketing/src"),
      "@commerce-fe":   path.resolve(__dirname, "../commerce/src"),
      "@catalog-fe":    path.resolve(__dirname, "../catalog/src"),
      "@developer-fe":  path.resolve(__dirname, "../developer/src"),
      "@compliance-fe": path.resolve(__dirname, "../compliance/src"),
      "@config-fe":     path.resolve(__dirname, "../config/src"),
      "@mrp-fe":        path.resolve(__dirname, "../mrp/src"),
      "@reports-fe":    path.resolve(__dirname, "../reports/src"),
      "@service-fe":    path.resolve(__dirname, "../service/src"),
    },
  },
  server: {
    allowedHosts: true,
    hmr: {
      protocol: "ws",
      host: "localhost",
      port: 5173,
    },
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        cookieDomainRewrite: { "api-gateway": ".localhost", "*": ".localhost" },
      },
    },
    cors: true,
  },
  build: {
    target: "esnext",
    minify: "esbuild",
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-query': ['@tanstack/react-query'],
          'vendor-i18n': ['i18next', 'react-i18next'],
          'vendor-charts': ['recharts', 'apexcharts'],
          'vendor-ui': ['@dnd-kit/core', '@dnd-kit/sortable'],
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
    sourcemap: false,
    cssCodeSplit: true,
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query', 'i18next'],
    exclude: [],
  },
  esbuild: {
    target: 'esnext',
    minifyIdentifiers: true,
    minifySyntax: true,
    minifyWhitespace: true,
  },
});