import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { shellSecurityPolicy } from "../lib/csp.ts"

type KeptFile = { url: string; hash: string }
type Shell = KeptFile & { headers: Record<string, string> }

const SHELL_URL = "/offline/match"

/** The text of `/sw.js` for what `next build` left in `buildDir`. */
export function buildWorker(buildDir: string): string {
  if (!isShellOn(buildDir)) return readFileSync(join(import.meta.dirname, "removal-worker.js"), "utf8")

  const html = readBuilt(buildDir, `server/app${SHELL_URL}.html`).toString()
  const policy = shellSecurityPolicy(inlineScriptsOf(html).map((script) => `'sha256-${sha256(script)}'`))
  return shellWorker(filesOf(html, buildDir), {
    url: SHELL_URL,
    hash: sha256(html),
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": policy,
      "X-Content-Type-Options": "nosniff",
    },
  })
}

export function shellWorker(files: KeptFile[], shell: Shell): string {
  const source = [`const FILES = ${JSON.stringify(files, null, 2)}`, `const SHELL = ${JSON.stringify(shell, null, 2)}`]
    .concat(readFileSync(join(import.meta.dirname, "shell-worker.js"), "utf8"))
    .join("\n")
  const version = createHash("sha256").update(source).digest("hex").slice(0, 16)
  return `const VERSION = "${version}"\n${source}`
}

/** What the build itself was made with, so that the worker never disagrees with the pages. */
function isShellOn(buildDir: string): boolean {
  const { config } = JSON.parse(readBuilt(buildDir, "required-server-files.json").toString()) as { config: { env?: Record<string, string> } }
  const value = config.env?.OFFLINE_SHELL
  if (value !== "on" && value !== "off") throw new Error("The build does not say if OFFLINE_SHELL is on or off. next.config.ts has to pass it on.")
  return value === "on"
}

function filesOf(html: string, buildDir: string): KeptFile[] {
  // A browser that runs workers never asks for the scripts marked `noModule`.
  const used = html.replaceAll(/<script[^>]* noModule=""><\/script>/g, "")
  const urls = new Set(used.match(/\/_next\/static\/[^"\\]+/g))
  if (urls.size === 0) throw new Error(`The page ${SHELL_URL} names no script or style, so its files cannot be listed.`)
  const [deployment = ""] = /\?dpl=[^"\\]+/.exec(used) ?? []

  const files: KeptFile[] = []
  // The set grows while it is read: a script names, without the `/_next/`, the ones that it loads on demand.
  for (const url of urls) {
    const path = url.replace(/\?.*/, "")
    const data = readBuilt(buildDir, path.replace("/_next/", ""), url)
    files.push({ url, hash: sha256(data) })
    for (const [chunk] of data.toString().matchAll(/\bstatic\/chunks\/[\w.~-]+\.(?:js|css)\b/g)) urls.add(`/_next/${chunk}${deployment}`)
  }
  return files.sort((a, b) => (a.url < b.url ? -1 : 1))
}

function inlineScriptsOf(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]* src=)[^>]*>([\s\S]*?)<\/script>/g)].map(([, script]) => script)
}

function readBuilt(buildDir: string, file: string, name = file): Buffer {
  const path = join(buildDir, file)
  if (!existsSync(path)) throw new Error(`The worker needs ${name}, which is not in ${buildDir}. Was "next build" run?`)
  return readFileSync(path)
}

function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("base64")
}
