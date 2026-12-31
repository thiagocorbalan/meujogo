import react from "@meujogo/eslint-config/react"
import nextPlugin from "@next/eslint-plugin-next"
import { defineConfig, globalIgnores } from "eslint/config"
import matchLayers from "./eslint-rules/match-layers.js"

export default defineConfig([
  globalIgnores([".next", "next-env.d.ts"]),
  react,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [nextPlugin.configs["core-web-vitals"]],
  },
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "match-layers": matchLayers },
    rules: { "match-layers/device-storage": "error" },
  },
  {
    files: ["features/{match,lineup,sessions}/**/*.{ts,tsx}", "lib/double-tap.ts", "lib/server-clock.ts"],
    plugins: { "match-layers": matchLayers },
    rules: { "match-layers/dependency-direction": "error" },
  },
])
