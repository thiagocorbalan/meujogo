// The build writes FILES, SHELL and VERSION above this.
const CACHE_PREFIX = "mj-shell-"
const CACHE = CACHE_PREFIX + VERSION
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
const MATCH_PATH = new RegExp(`^/g/[^/]+/sessions/${UUID}/matches/${UUID}$`)
const files = new Map(FILES.map((file) => [file.url, file]))

self.addEventListener("install", (event) => event.waitUntil(keepFiles()))
self.addEventListener("activate", (event) => event.waitUntil(dropOldCaches()))
self.addEventListener("fetch", (event) => {
  const { request } = event
  const { origin, pathname, search } = new URL(request.url)
  if (request.method !== "GET" || origin !== self.location.origin) return
  if (request.mode === "navigate") {
    if (MATCH_PATH.test(pathname)) event.respondWith(fetch(request).catch(() => shellOrError()))
    return
  }
  const file = files.get(pathname + search)
  if (file) event.respondWith(keptOrNetwork(file, request))
})

async function keepFiles() {
  const cache = await caches.open(CACHE)
  await cache.addAll(
    [SHELL, ...FILES].map(({ url, hash }) => new Request(url, { integrity: `sha256-${hash}`, cache: "no-cache", credentials: "omit", redirect: "error" }))
  )
}

async function dropOldCaches() {
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE).map((name) => caches.delete(name)))
}

/** The headers of the kept copy may have been changed too, so the policy of the shell comes from here. */
async function shellOrError() {
  const kept = await keptCopyOf(SHELL)
  return kept ? new Response(kept.body, { headers: SHELL.headers }) : Response.error()
}

async function keptOrNetwork(file, request) {
  const kept = await keptCopyOf(file).catch(() => null)
  return kept && isUsable(kept, file) ? kept : fetch(request)
}

/** With the right bytes, but another status or type, the page would refuse the file even with network. */
function isUsable({ status, headers }, { kind }) {
  const type = new RegExp(`^(text|application|font)/${kind}(; ?charset=utf-8)?$`, "i")
  return status === 200 && type.test(headers.get("Content-Type") ?? "")
}

/** Any script of the site can write to the cache, so only what has the bytes that the build listed is taken from it. */
async function keptCopyOf({ url, hash }) {
  const cache = await caches.open(CACHE)
  const kept = await cache.match(url)
  if (!kept) return null
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await kept.clone().arrayBuffer()))
  // Not a new response: the browser keeps the compiled script with this one.
  return btoa(String.fromCharCode(...digest)) === hash ? kept : null
}
