export type Comparison<T> = (one: T, other: T) => number

/** Best first. Items that compare equal share a group, in the order received. */
export function groupTied<T>(
  items: readonly T[],
  compare: Comparison<T>
): T[][] {
  const groups: T[][] = []
  for (const item of [...items].sort(compare)) {
    const lastGroup = groups.at(-1)
    if (lastGroup && compare(lastGroup[0], item) === 0) lastGroup.push(item)
    else groups.push([item])
  }
  return groups
}

/** A group shares its position, and the next one skips: 1, 1, 3. */
export function withPositions<T>(
  groups: readonly (readonly T[])[]
): (T & { readonly position: number })[] {
  let ahead = 0
  return groups.flatMap((group) => {
    const position = ahead + 1
    ahead += group.length
    return group.map((item) => ({ ...item, position }))
  })
}
