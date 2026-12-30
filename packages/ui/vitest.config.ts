import { availableParallelism } from "node:os"
import { defineConfig } from "vitest/config"

const cores = availableParallelism()

export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    pool: "vmForks",
    // VM contexts leak the modules they import, so a worker has to be recycled before it takes too much memory.
    vmMemoryLimit: "1GB",
    maxWorkers: process.env.CI ? cores : Math.min(8, cores),
  },
})
