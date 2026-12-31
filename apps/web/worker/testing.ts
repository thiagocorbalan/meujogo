import { createHash } from "node:crypto"
import { vi } from "vitest"

export const ORIGIN = "https://app.example"

export const sha256 = (data: string) => createHash("sha256").update(data).digest("base64")

type Handler = (event: { waitUntil: (work: Promise<unknown>) => void; respondWith: (answer: Promise<Response>) => void; request?: unknown; data?: unknown; source?: unknown }) => void
type Asked = { method?: string; mode?: string }

/** A worker running over a network that answers what `server` holds; an address that it does not hold cannot be reached. */
export function startWorker(source: string, server: Record<string, () => Response | Promise<Response>>) {
  const handlers = new Map<string, Handler>()
  const caches = fakeCaches()
  const sent: Request[] = []
  const self = {
    location: new URL(ORIGIN),
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(), matchAll: vi.fn() },
    registration: { unregister: vi.fn(() => Promise.resolve(true)) },
  }

  class SiteRequest extends Request {
    constructor(url: string, init?: RequestInit) {
      super(new URL(url, ORIGIN), init)
    }
  }

  function network(request: Request): Promise<Response> {
    sent.push(request)
    const answer = server[request.url.replace(ORIGIN, "")]
    return answer ? Promise.resolve(answer()) : Promise.reject(new TypeError("Failed to fetch"))
  }

  async function fetchWithIntegrity(request: Request): Promise<Response> {
    const response = await network(request)
    const isIntact = !request.integrity || request.integrity === `sha256-${sha256(await response.clone().text())}`
    if (!isIntact) throw new TypeError("Failed integrity check")
    return response
  }

  caches.fetch = fetchWithIntegrity
  new Function("self", "caches", "fetch", "Request", source)(self, caches, fetchWithIntegrity, SiteRequest)

  const extended: Promise<unknown>[] = []

  async function lifecycle(type: "install" | "activate") {
    const work: Promise<unknown>[] = []
    handlers.get(type)?.({ waitUntil: (promise) => void work.push(promise), respondWith: () => {} })
    await Promise.all(work)
  }

  return {
    self,
    caches,
    server,
    sent,
    listensTo: () => [...handlers.keys()],
    install: () => lifecycle("install"),
    activate: () => lifecycle("activate"),
    /** What goes on after the answers. */
    background: () => Promise.all(extended),
    hear: (data: unknown, url: string) => handlers.get("message")?.({ waitUntil: () => {}, respondWith: () => {}, data, source: { url: new URL(url, ORIGIN).href } }),
    /** `null` when the worker leaves the request to the browser. */
    ask(url: string, { method = "GET", mode = "no-cors" }: Asked = {}): Promise<Response> | null {
      let answer: Promise<Response> | null = null
      // A page is the only one that can ask with the mode `navigate`, which `Request` refuses to be built with.
      const request = { url: new URL(url, ORIGIN).href, method, mode, integrity: "" }
      handlers.get("fetch")?.({ request, waitUntil: (promise) => void extended.push(promise), respondWith: (promise) => void (answer = promise) })
      return answer
    },
  }
}

function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>()
  const storage = {
    fetch: (request: Request): Promise<Response> => Promise.reject(new Error(request.url)),
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (name: string) => Promise.resolve(stores.delete(name)),
    open(name: string) {
      const store = stores.get(name) ?? new Map<string, Response>()
      stores.set(name, store)
      return Promise.resolve({
        async addAll(requests: Request[]) {
          const answers = await Promise.all(requests.map((request) => storage.fetch(request)))
          if (answers.some(({ ok }) => !ok)) throw new TypeError("Request failed")
          requests.forEach(({ url }, index) => store.set(url.replace(ORIGIN, ""), answers[index]))
        },
        put: (url: string, response: Response) => Promise.resolve(void store.set(url, response)),
        delete: (url: string) => Promise.resolve(store.delete(url)),
        match: (url: string) => Promise.resolve(store.get(url)?.clone()),
        keys: () => Promise.resolve([...store.keys()].map((url) => new Request(new URL(url, ORIGIN)))),
      })
    },
    /** What is kept in all of them. */
    addresses: () => [...stores.values()].flatMap((store) => [...store.keys()]),
  }
  return storage
}
