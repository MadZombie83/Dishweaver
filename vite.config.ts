import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [react()],
  // The About screen shows the same version the APK carries.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Tool caches contain HTML docs; never scan the entire workspace for entry points.
  optimizeDeps: { entries: ["index.html"] },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    host: "127.0.0.1", port: 5174, strictPort: true,
    fs: {
      strict: true,
      // Watching exclusions are not HTTP access controls. Preserve Vite's default
      // secret-file exclusions and deny private workspace material explicitly.
      deny: [".env", ".env.*", "*.{crt,pem,key,keystore,jks}", "**/.git/**", "**/.aws/**", "**/.codex/**", "**/.agents/**", "**/work/**", "**/backups/**", "**/archive/**", "**/releases/**"],
    },
    // Keep archived projects and local Android toolchains out of the dev watcher.
    watch: { ignored: ["**/archive/**", "**/work/**", "**/backups/**", "**/releases/**", "**/android/**"] },
  },
});
