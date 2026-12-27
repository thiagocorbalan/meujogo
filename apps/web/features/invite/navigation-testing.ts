import { useSyncExternalStore } from "react"

const listeners = new Set<() => void>()

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  window.addEventListener("popstate", onChange)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener("popstate", onChange)
  }
}

function change(method: "pushState" | "replaceState", path: string) {
  window.history[method](null, "", path)
  listeners.forEach((listener) => listener())
}

const router = {
  push: (path: string) => change("pushState", path),
  replace: (path: string) => change("replaceState", path),
  back: () => window.history.back(),
}

export const useAddress = () =>
  useSyncExternalStore(subscribe, () => window.location.pathname + window.location.search)

/** `next/navigation` over the real history of the browser. */
export const nextNavigation = {
  useRouter: () => router,
  usePathname: () => useAddress().replace(/\?.*/, ""),
}
