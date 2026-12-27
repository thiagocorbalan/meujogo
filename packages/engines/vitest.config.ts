import { defineConfig } from "vitest/config"

export default defineConfig({
  // Vitest empties every stylesheet by default, even one imported as text.
  test: { css: true },
})
