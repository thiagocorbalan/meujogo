import { useSyncExternalStore } from "react"
import { vi } from "vitest"

export const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() }

/** `next/navigation` over the history of the browser, as the router does with `pushState` and the back button. */
export const nextNavigation = {
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribeToAddress, () => window.location.search)),
}

function subscribeToAddress(onChange: () => void): () => void {
  const spies = (["pushState", "replaceState"] as const).map((method) => {
    const original = window.history[method].bind(window.history)
    return vi.spyOn(window.history, method).mockImplementation((...change) => {
      original(...change)
      onChange()
    })
  })
  window.addEventListener("popstate", onChange)
  return () => {
    spies.forEach((spy) => spy.mockRestore())
    window.removeEventListener("popstate", onChange)
  }
}
