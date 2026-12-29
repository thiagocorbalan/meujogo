import assert from "node:assert/strict"
import { globSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { test } from "node:test"

const ROOT = join(import.meta.dirname, "../..")
const read = (file) => readFileSync(join(ROOT, file), "utf8")

function foldersWithDependencies() {
  const manifests = [
    "package.json",
    ...globSync("{apps,packages}/*/package.json", { cwd: ROOT }),
  ]
  return manifests
    .filter((file) => {
      const { dependencies, devDependencies } = JSON.parse(read(file))
      return dependencies || devDependencies
    })
    .map((file) => join(dirname(file), "node_modules"))
}

const mounted = [
  ...read("docker-compose.yml").matchAll(/^ *- meujogo-[a-z-]+:\/app\/(.+)$/gm),
]
  .map(([, path]) => path)
  .sort()

test("every package with dependencies keeps them in a volume, apart from the computer's", () => {
  assert.deepEqual(
    mounted.filter((path) => path.endsWith("node_modules")),
    foldersWithDependencies().sort()
  )
})

test("the image creates every mount point, so the volumes are not owned by root", () => {
  const created = read("infra/docker/dev.Dockerfile")
    .split("\n")
    .map((line) => line.replace("\\", "").trim())

  assert.deepEqual(
    mounted.filter((path) => !created.includes(path)),
    []
  )
})
