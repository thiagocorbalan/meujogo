import path from "node:path"

const SOURCE_ROOT = path.resolve(import.meta.dirname, "../src")

const LAYERS = ["domain", "application", "infrastructure", "presentation"]

const ALLOWED_LAYERS = {
  kernel: ["kernel"],
  domain: ["kernel", "domain"],
  application: ["kernel", "domain", "application"],
  infrastructure: [
    "kernel",
    "domain",
    "application",
    "infrastructure",
    "outside",
  ],
  presentation: ["kernel", "domain", "application", "presentation", "outside"],
}

const ALLOWED_PACKAGES = {
  kernel: [],
  domain: [],
  application: ["@meujogo/engines", "@meujogo/shared"],
}

const TEST_PACKAGES = ["vitest"]

function locate(file) {
  const [area, moduleName, layer, ...rest] = path
    .relative(SOURCE_ROOT, file)
    .split(path.sep)
  if (area === "kernel") return { layer: "kernel" }
  if (area !== "modules" || !moduleName) return { layer: "outside" }
  const isInLayer = LAYERS.includes(layer) && rest.length > 0
  return { moduleName, layer: isInLayer ? layer : "module-root" }
}

function targetLayer(from, resolved) {
  const target = locate(resolved)
  const isAnotherModule =
    target.moduleName && target.moduleName !== from.moduleName
  return isAnotherModule ? "another module" : target.layer
}

function packageName(source) {
  const parts = source.split("/")
  return source.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]
}

function isAllowedPackage(layer, name, isTest) {
  const allowed = ALLOWED_PACKAGES[layer]
  if (!allowed) return true
  return allowed.includes(name) || (isTest && TEST_PACKAGES.includes(name))
}

const dependencyDirection = {
  meta: {
    type: "problem",
    docs: {
      description: "Module layers only depend inward (apps/api/AGENTS.md).",
    },
    messages: {
      layer: "{{from}} cannot import {{target}}: dependencies point inward.",
      package: "{{from}} cannot import the package {{name}}.",
    },
    schema: [],
  },
  create(context) {
    const from = locate(context.filename)
    if (!ALLOWED_LAYERS[from.layer]) return {}
    const isTest = /\.test\.ts$/.test(context.filename)
    const directory = path.dirname(context.filename)

    function check(node) {
      const source = node?.value
      if (typeof source !== "string") return
      if (!source.startsWith(".")) {
        const name = packageName(source)
        if (!isAllowedPackage(from.layer, name, isTest)) {
          context.report({
            node,
            messageId: "package",
            data: { from: from.layer, name },
          })
        }
        return
      }
      const target = targetLayer(from, path.resolve(directory, source))
      if (!ALLOWED_LAYERS[from.layer].includes(target)) {
        context.report({
          node,
          messageId: "layer",
          data: { from: from.layer, target },
        })
      }
    }

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) =>
        node.source.type === "Literal" && check(node.source),
    }
  },
}

export default {
  meta: { name: "layers" },
  rules: { "dependency-direction": dependencyDirection },
}
