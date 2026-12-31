import { useState } from "react"

/** `number` is another one each time that something opens, to be the key of what starts over. */
type OpenedSheet<Name extends string> = { readonly number: number; readonly isOpen: boolean; readonly name: Name }

/** Which one of the sheets of a screen is open. It stays on the way out. */
export function useOpenedSheet<Name extends string>() {
  const [sheet, setSheet] = useState<OpenedSheet<Name> | null>(null)
  return {
    sheet,
    open: (name: Name) => setSheet((current) => ({ number: (current?.number ?? 0) + 1, isOpen: true, name })),
    close: () => setSheet((current) => current && { ...current, isOpen: false }),
    /** For a sheet that nobody can use anymore, so that it is not found open later. */
    discard: () => setSheet(null),
  }
}
