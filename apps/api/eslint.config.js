import node from "@meujogo/eslint-config/node"
import { defineConfig } from "eslint/config"

const LAYERS_MESSAGE = "Dependencies point inward: see apps/api/AGENTS.md."
const SIDES_MESSAGE =
  "Only <domain>.module.ts wires presentation to infrastructure."

const testFiles = ["**/*.test.ts"]

function allowOnly(allowed) {
  return [
    "error",
    {
      patterns: [
        {
          regex: `^(?!(?:${allowed.join("|")}))`,
          message: LAYERS_MESSAGE,
        },
      ],
    },
  ]
}

function forbid(group) {
  return ["error", { patterns: [{ group, message: SIDES_MESSAGE }] }]
}

function innerLayer(files, allowed) {
  return [
    {
      files,
      ignores: testFiles,
      rules: { "no-restricted-imports": allowOnly(allowed) },
    },
    {
      files: files.map((glob) => glob.replace(/\.ts$/, ".test.ts")),
      rules: { "no-restricted-imports": allowOnly([...allowed, "vitest$"]) },
    },
  ]
}

const OWN_FOLDER = "\\./"
const SHARED_CONTRACTS = "@meujogo/shared$"

export default defineConfig([
  node,
  {
    files: ["src/modules/*/infrastructure/**/*.ts"],
    rules: { "no-restricted-imports": forbid(["**/presentation/**"]) },
  },
  {
    files: ["src/modules/*/presentation/**/*.ts"],
    rules: { "no-restricted-imports": forbid(["**/infrastructure/**"]) },
  },
  ...innerLayer(
    ["src/modules/*/application/*.ts"],
    [OWN_FOLDER, "\\.\\./domain/", SHARED_CONTRACTS]
  ),
  ...innerLayer(
    ["src/modules/*/application/*/**/*.ts"],
    [
      OWN_FOLDER,
      "\\.\\./(?!\\.\\./)",
      "\\.\\./\\.\\./domain/",
      SHARED_CONTRACTS,
    ]
  ),
  ...innerLayer(["src/modules/*/domain/**/*.ts"], [OWN_FOLDER]),
])
