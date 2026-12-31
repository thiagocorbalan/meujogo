import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { buildShellWorker } from "./build-worker.ts"

const appDir = join(import.meta.dirname, "..")
const worker = buildShellWorker(join(appDir, ".next"))

// The removal worker is there since before the build, and stays when this fails.
if (worker) writeFileSync(join(appDir, "public/sw.js"), worker)
