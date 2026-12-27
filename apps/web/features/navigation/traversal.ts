/** Sent on `window` before the router hears of a back or forward; canceled, the router never does. */
export const TRAVERSAL_EVENT = "app:traversal"

/**
 * On `window`, Chromium calls the listeners of `popstate` in the order they were added, even the capturing
 * ones, so this has to come before the one of the router.
 */
export function announceTraversals(): void {
  window.addEventListener("popstate", (event) => {
    const isAllowed = window.dispatchEvent(new Event(TRAVERSAL_EVENT, { cancelable: true }))
    if (!isAllowed) event.stopImmediatePropagation()
  })
}
