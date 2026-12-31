import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { buildWorker } from "./build-worker.ts"

const appDir = join(import.meta.dirname, "..")
const publicDir = join(appDir, "public")

mkdirSync(publicDir, { recursive: true })
writeFileSync(join(publicDir, "sw.js"), buildWorker(join(appDir, ".next")))
