import { useSearchParams } from "next/navigation"

/** The tab of the address, or the first one when it is not among the ones of the reader. */
export function useAddressTab<Tab extends string>(tabs: readonly [Tab, ...Tab[]]) {
  const params = useSearchParams()
  const asked = params.get("tab")
  const [first] = tabs
  const tab = tabs.find((one) => one === asked) ?? first

  function open(next: Tab): void {
    const search = new URLSearchParams(params)
    if (next === first) search.delete("tab")
    else search.set("tab", next)
    const query = search.toString()
    // Of the browser, because the router would read the page again from the server.
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname)
  }

  return { tab, open }
}
