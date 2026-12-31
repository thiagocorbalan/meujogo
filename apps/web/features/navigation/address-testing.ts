import { useSyncExternalStore } from "react"
import { vi } from "vitest"

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The one of Next, which `replaceState` also changes, once the test is at an address. */
export function useSearchParams(): URLSearchParams {
  return new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search))
}

/** Until the mocks are restored, a `replaceState` is told to who reads the address. */
export function startAt(address: string): void {
  const replaceState = window.history.replaceState.bind(window.history)
  replaceState(null, "", address)
  vi.spyOn(window.history, "replaceState").mockImplementation((...change) => {
    replaceState(...change)
    listeners.forEach((listener) => listener())
  })
}
