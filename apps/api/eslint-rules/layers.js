import path from "node:path"

const LAYERS = ["domain", "application", "infrastructure", "presentation"]

const ALLOWED_LAYERS = {
  domain: ["domain"],
  application: ["domain", "application"],
  infrastructure: ["domain", "application", "infrastructure", "outside"],
  presentation: ["domain", "application", "presentation", "outside"],
}

const ALLOWED_PACKAGES = {
  domain: [],
  application: ["@meujogo/shared"],
}

const TEST_PACKAGES = ["vitest"]

function locate(file) {
  const parts = path.normalize(file).split(path.sep)
  const index = parts.lastIndexOf("modules")
  if (index < 1 || parts[index - 1] !== "src") return null
  const moduleDir = parts.slice(0, index + 2).join(path.sep)
  const layer = parts[index + 2]
  if (!moduleDir || !layer) return null
  return { moduleDir, layer: LAYERS.includes(layer) ? layer : "module-root" }
}

function targetLayer(from, resolved) {
  const relative = path.relative(from.moduleDir, resolved)
  if (relative.startsWith("..") || path.isAbsolute(relative)) return "outside"
  const [first, ...rest] = relative.split(path.sep)
  return LAYERS.includes(first) && rest.length > 0 ? first : "module-root"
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
    if (!from || from.layer === "module-root") return {}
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
