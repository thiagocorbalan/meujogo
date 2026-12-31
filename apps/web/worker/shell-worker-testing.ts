import { shellWorker } from "./build-worker"
import { sha256, startWorker } from "./testing"

export const ID = "33333333-3333-4333-8333-333333333333"
export const MATCH = `/g/racha/sessions/${ID}/matches/${ID}`
export const SHELL = "<main>casca</main>"
export const SCRIPT = "/_next/static/chunks/a.js?dpl=1"
export const STYLE = "/_next/static/chunks/a.css"
export const POLICY = "default-src 'none'"

export type PublishedWorker = ReturnType<typeof published>

export function published() {
  const source = shellWorker(
    [
      { url: SCRIPT, hash: sha256("run()"), kind: "javascript" },
      { url: STYLE, hash: sha256("p{}"), kind: "css" },
    ],
    { url: "/offline/match", hash: sha256(SHELL), headers: { "Content-Type": "text/html", "Content-Security-Policy": POLICY } }
  )
  return startWorker(source, {
    [SCRIPT]: () => new Response("run()", { headers: { "Content-Type": "text/javascript" } }),
    [STYLE]: () => new Response("p{}", { headers: { "Content-Type": "text/css" } }),
    "/offline/match": () => new Response(SHELL),
  })
}

export async function installed() {
  const worker = published()
  await worker.install()
  worker.sent.length = 0
  return worker
}

export function goOffline({ server }: { server: Record<string, unknown> }) {
  for (const url of Object.keys(server)) delete server[url]
}

export async function cacheNameOf(worker: PublishedWorker) {
  const [name] = await worker.caches.keys()
  return name
}

export async function tamper(worker: PublishedWorker, url: string, body = "steal()") {
  const cache = await worker.caches.open(await cacheNameOf(worker))
  await cache.put(url, new Response(body, { headers: { "Content-Security-Policy": "script-src *" } }))
}
