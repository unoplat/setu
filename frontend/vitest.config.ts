import { fileURLToPath } from "node:url"
import { defineConfig } from "vite-plus"
import { playwright } from "vite-plus/test/browser-playwright"

// Keep the test server independent of the Frappe proxy, route generator
// and production asset plugins used by bench build.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  // Scan both suites before the first browser page opens. Otherwise loading
  // the editor after the smaller save suite can trigger a Vite reload in CI.
  optimizeDeps: {
    entries: ["tests/**/*.test.tsx"],
    exclude: ["vite-plus/test", "vite-plus/test/browser"],
  },
  test: {
    include: ["tests/**/*.test.tsx"],
    testTimeout: 15_000,
    expect: { poll: { timeout: 5_000 } },
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
})
