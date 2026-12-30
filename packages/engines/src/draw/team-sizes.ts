/** At most 1 player apart, as in any draw. */
export function areSizesClose(sizes: readonly number[]): boolean {
  return Math.max(...sizes) - Math.min(...sizes) <= 1
}
