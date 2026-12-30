export function assertIntegerAtLeast(
  name: string,
  value: number,
  minimum: number
): void {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(
      `${name} must be an integer of at least ${String(minimum)}, got ${String(value)}`
    )
  }
}

export function assertUniqueIds(
  listName: string,
  items: readonly { readonly id: string }[]
): void {
  const seen = new Set<string>()
  for (const { id } of items) {
    if (typeof id !== "string") {
      throw new RangeError(`every id in ${listName} must be a string`)
    }
    if (seen.has(id)) throw new RangeError(`duplicate id in ${listName}: ${id}`)
    seen.add(id)
  }
}
