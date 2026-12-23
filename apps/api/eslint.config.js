import node from "@meujogo/eslint-config/node"
import { defineConfig } from "eslint/config"

const outerLayers = [
  {
    group: [
      "@nestjs/*",
      "better-auth",
      "better-auth/*",
      "@better-auth/*",
      "drizzle-orm",
      "drizzle-orm/*",
      "pg",
      "resend",
    ],
    message: "domain and application stay free of frameworks and libraries.",
  },
  {
    group: [
      "**/infrastructure/**",
      "**/presentation/**",
      "**/db/**",
      "**/config/**",
    ],
    message: "Dependencies point inward: see apps/api/AGENTS.md.",
  },
]

export default defineConfig([
  node,
  {
    files: ["src/modules/*/application/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: outerLayers }],
    },
  },
  {
    files: ["src/modules/*/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...outerLayers,
            {
              group: ["**/application/**"],
              message: "The domain depends on nothing outside itself.",
            },
          ],
        },
      ],
    },
  },
])
