// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

import { pulseServerFnBase, pulseViteBase } from "./src/lib/app-base";

const mode = process.argv.includes("dev") ? "development" : "production";

export default defineConfig({
  tanstackStart: {
    router: {
      basepath: mode === "development" ? "/pulse" : "/",
    },
    serverFns: {
      base: pulseServerFnBase(mode),
    },
  },
  vite: {
    base: pulseViteBase(mode),
    server: {
      host: "::",
      port: 8083,
      strictPort: true,
      origin: "http://localhost:3000",
    },
  },
});
