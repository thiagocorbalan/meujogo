import { createHash } from "node:crypto"
import { existsSync, globSync, readFileSync } from "node:fs"
import { extname, join } from "node:path"
import { shellSecurityPolicy } from "../lib/csp.ts"

type KeptFile = { url: string; hash: string; kind: string }
type Shell = { url: string; hash: string; headers: Record<string, string> }

const SHELL_URL = "/offline/match"
/** The second half of the type that a server gives to each file. */
const KINDS: Record<string, string> = { ".js": "javascript", ".css": "css", ".woff2": "woff2" }

/** The text of the worker for what `next build` left in `buildDir`, or nothing when it was made with the shell off. */
export function buildShellWorker(buildDir: string): string | null {
  const setting = settingsOf(buildDir)
  if (!isShellOn(setting("OFFLINE_SHELL"))) return null

  const html = shellPageIn(buildDir)
  const policy = shellSecurityPolicy({
    scriptHashes: inlineScriptsOf(html).map((script) => `'sha256-${sha256(script)}'`).join(" "),
    styleHashes: setting("CSP_STYLE_HASHES"),
    apiOrigin: setting("API_ORIGIN"),
  })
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
function settingsOf(buildDir: string): (name: string) => string {
  const { config } = JSON.parse(readBuilt(buildDir, "required-server-files.json").toString()) as { config: { env?: Record<string, string> } }
  return (name) => {
    const value = config.env?.[name]
    if (!value) throw new Error(`The build does not say its ${name}. next.config.ts has to pass it on.`)
    return value
  }
}

function isShellOn(value: string): boolean {
  if (value !== "on" && value !== "off") throw new Error(`OFFLINE_SHELL is ${value} in the build, and has to be on or off.`)
  return value === "on"
}

/** A build with an adapter, which a hosting platform can set, leaves its pages in the second place. */
function shellPageIn(buildDir: string): string {
  const [page] = globSync([`server/app${SHELL_URL}.html`, `server/route-cache/APP_PAGE/*/$${SHELL_URL}.html`], { cwd: buildDir })
  if (!page) throw new Error(`The page ${SHELL_URL} is not in ${buildDir}, so there is no shell to keep. Was "next build" run?`)
  return readBuilt(buildDir, page).toString()
}

function filesOf(html: string, buildDir: string): KeptFile[] {
  // A browser that runs workers never asks for the scripts marked `noModule`.
  const used = html.replaceAll(/<script[^>]* noModule=""><\/script>/g, "")
  const elsewhere = addressesIn(used).find((url) => !url.startsWith("/_next/static/"))
  if (elsewhere) throw new Error(`The page ${SHELL_URL} uses ${elsewhere}, which is not where the worker looks for files.`)
  const urls = new Set(used.match(/\/_next\/static\/[^"\\]+/g))
  if (urls.size === 0) throw new Error(`The page ${SHELL_URL} names no script or style, so its files cannot be listed.`)
  const [deployment = ""] = /\?dpl=[^"\\]+/.exec(used) ?? []

  const files: KeptFile[] = []
  // The set grows while it is read: a script names, without the `/_next/`, the ones that it loads on demand.
  for (const url of urls) {
    const path = url.replace(/\?.*/, "")
    const kind = KINDS[extname(path)]
    if (!kind) throw new Error(`The page ${SHELL_URL} uses ${url}, a kind of file that the worker does not know.`)
    const data = readBuilt(buildDir, path.replace("/_next/", ""), url)
    files.push({ url, hash: sha256(data), kind })
    for (const [file] of data.toString().matchAll(/\bstatic\/[\w./~-]+\.(?:js|css)\b/g)) urls.add(`/_next/${file}${deployment}`)
  }
  return files.sort((a, b) => (a.url < b.url ? -1 : 1))
}

/** Of the scripts, styles and fonts that the page itself asks for. The icons of the tab are left to the browser. */
function addressesIn(html: string): string[] {
  const tags = html.match(/<script[^>]* src="[^"]*"|<link [^>]*rel="(?:stylesheet|preload)"[^>]*>/g) ?? []
  return tags.flatMap((tag) => / (?:src|href)="([^"]*)"/.exec(tag)?.[1] ?? [])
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
