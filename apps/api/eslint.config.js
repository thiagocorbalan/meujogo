import node from "@meujogo/eslint-config/node"
import { defineConfig } from "eslint/config"
import layers from "./eslint-rules/layers.js"

export default defineConfig([
  node,
  {
    files: ["src/modules/**/*.ts"],
    plugins: { layers },
    rules: { "layers/dependency-direction": "error" },
  },
])
