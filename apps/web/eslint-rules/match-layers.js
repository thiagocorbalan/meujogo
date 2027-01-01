import path from "node:path"

const WEB_ROOT = path.resolve(import.meta.dirname, "..")
const MATCH_ROOT = path.join(WEB_ROOT, "features/match")
/** Outside the feature, what some layer may import. */
const SHARED_MODULES = [
  "lib/account-errors",
  "lib/api-client",
  "lib/double-tap",
  "lib/sending-state",
  "lib/server-clock",
  "features/lineup/lineup-since-start",
  "features/lineup/squad",
]
/** Outside the feature, what holds to the same as the use cases, which import it. */
const APPLICATION_MODULES = SHARED_MODULES.filter((module) => module !== "lib/api-client" && module !== "lib/account-errors")
/** What the match is made on top of, and so does not know it. */
const FEATURES_BELOW = ["features/lineup", "features/sessions"]

/** What each layer may import from the app. `ui` puts the others together, and may import anything. */
const ALLOWED_TARGETS = {
  application: ["application", ...APPLICATION_MODULES],
  adapters: ["application", "adapters", ...SHARED_MODULES],
}

/** Of `@meujogo/shared`, the use cases take only types: its schemas belong to the network. */
const PACKAGES = {
  application: { "@meujogo/engines": "all", "@meujogo/shared": "types" },
  adapters: { "@meujogo/engines": "all", "@meujogo/shared": "all", zod: "all" },
}

const TEST_PACKAGES = ["vitest", "fake-indexeddb"]

const BROWSER_GLOBALS = [
  "fetch",
  "indexedDB",
  "window",
  "document",
  "navigator",
  "globalThis",
  "self",
  "XMLHttpRequest",
  "localStorage",
  "sessionStorage",
  "EventSource",
  "WebSocket",
  "BroadcastChannel",
  "caches",
]

/** The only one that knows the storage of the device, and so what is kept there and for whom. */
const DEVICE_STORAGE = "features/match/adapters/device-storage"
const STORAGE_GLOBAL = "indexedDB"

function moduleOf(file) {
  return path.relative(WEB_ROOT, file).replace(/\.[jt]sx?$/, "")
}

function layerOf(file) {
  if (APPLICATION_MODULES.includes(moduleOf(file))) return "application"
  const [layer, ...rest] = path.relative(MATCH_ROOT, file).split(path.sep)
  return rest.length > 0 && layer in ALLOWED_TARGETS ? layer : null
}

function isBelowMatch(file) {
  return FEATURES_BELOW.some((feature) => moduleOf(file).startsWith(`${feature}/`))
}

function isOfMatch(resolved) {
  return `${resolved}/`.startsWith(`${MATCH_ROOT}/`)
}

/** Every use of what the file does not declare. */
function globalsOf({ scopeManager: { globalScope } }) {
  const declared = globalScope.variables.flatMap(({ defs, references }) => (defs.length === 0 ? references : []))
  return [...globalScope.through, ...declared].map(({ identifier }) => identifier)
}

function targetOf(resolved) {
  const inWeb = moduleOf(resolved)
  if (SHARED_MODULES.includes(inWeb)) return inWeb
  const [first, ...rest] = path.relative(MATCH_ROOT, resolved).split(path.sep)
  return first === ".." || rest.length === 0 ? "outside" : first
}

function packageName(source) {
  const parts = source.split("/")
  return source.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]
}

/** `import type { A }`, `export type { A } from` and `import { type A }`. */
function isTypeOnly({ importKind, exportKind, specifiers = [] }) {
  if (importKind === "type" || exportKind === "type") return true
  return (
    specifiers.length > 0 &&
    specifiers.every(
      (specifier) =>
        specifier.importKind === "type" || specifier.exportKind === "type"
    )
  )
}

function isAllowedPackage(layer, source, declaration, isTest) {
  const name = packageName(source)
  if (isTest && TEST_PACKAGES.includes(name)) return true
  const allowed = PACKAGES[layer][name]
  return allowed === "all" || (allowed === "types" && isTypeOnly(declaration))
}

const dependencyDirection = {
  meta: {
    type: "problem",
    docs: {
      description: "The use cases of the match know neither React nor the network.",
    },
    messages: {
      layer: "{{from}} cannot import {{target}}: dependencies point inward.",
      package: "{{from}} cannot import {{source}}.",
      dynamic: "{{from}} cannot import what is only known when it runs.",
      above: "What the match is made on top of cannot import it.",
      global: "{{from}} cannot use {{name}}: it has to come in as a parameter.",
    },
    schema: [],
  },
  create(context) {
    const from = layerOf(context.filename)
    const isBelow = isBelowMatch(context.filename)
    if (!from && !isBelow) return {}
    const isTest = /\.test\.ts$/.test(context.filename)
    const directory = path.dirname(context.filename)

    function check(node, declaration) {
      const source = node?.value
      if (typeof source !== "string") return
      if (isBelow && source.startsWith(".") && isOfMatch(path.resolve(directory, source))) {
        return context.report({ node, messageId: "above" })
      }
      if (!from) return
      if (!source.startsWith(".")) {
        if (!isAllowedPackage(from, source, declaration, isTest)) {
          context.report({ node, messageId: "package", data: { from, source } })
        }
        return
      }
      const target = targetOf(path.resolve(directory, source))
      if (!ALLOWED_TARGETS[from].includes(target)) {
        context.report({ node, messageId: "layer", data: { from, target } })
      }
    }

    function checkDynamic(node) {
      if (typeof node.source.value === "string") check(node.source, node)
      else if (from) context.report({ node: node.source, messageId: "dynamic", data: { from } })
    }

    function checkGlobals() {
      for (const identifier of globalsOf(context.sourceCode)) {
        if (!BROWSER_GLOBALS.includes(identifier.name)) continue
        context.report({
          node: identifier,
          messageId: "global",
          data: { from, name: identifier.name },
        })
      }
    }

    return {
      ImportDeclaration: (node) => check(node.source, node),
      ExportNamedDeclaration: (node) => check(node.source, node),
      ExportAllDeclaration: (node) => check(node.source, node),
      ImportExpression: checkDynamic,
      TSImportType: (node) => check(node.source, { importKind: "type" }),
      ...(from === "application" ? { "Program:exit": checkGlobals } : {}),
    }
  },
}

const deviceStorage = {
  meta: {
    type: "problem",
    docs: { description: "Only one file opens the database of the device." },
    messages: { storage: "Only the storage of the device can use indexedDB: ask what is kept through who keeps it." },
    schema: [],
  },
  create(context) {
    if (moduleOf(context.filename) === DEVICE_STORAGE || /\.test\.tsx?$/.test(context.filename)) return {}
    const report = (node) => context.report({ node, messageId: "storage" })
    return {
      /** `window.indexedDB` */
      MemberExpression({ property, computed }) {
        const name = computed ? property.value : property.name
        if (name === STORAGE_GLOBAL) report(property)
      },
      "Program:exit"() {
        globalsOf(context.sourceCode)
          .filter(({ name }) => name === STORAGE_GLOBAL)
          .forEach(report)
      },
    }
  },
}

export default {
  meta: { name: "match-layers" },
  rules: { "dependency-direction": dependencyDirection, "device-storage": deviceStorage },
}
