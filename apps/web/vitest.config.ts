import { availableParallelism } from "node:os"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["../../packages/ui/vitest.setup.ts"],
    pool: "vmForks",
    // VM contexts leak the modules they import, so a worker has to be recycled before it takes too much memory.
    vmMemoryLimit: "1GB",
    maxWorkers: process.env.CI ? undefined : Math.min(8, availableParallelism()),
  },
})
