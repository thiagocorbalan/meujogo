/** Adding decimals in another order can change the last digit of the total. */
export function sumInAnyOrder(values: readonly number[]): number {
  return [...values]
    .sort((one, other) => one - other)
    .reduce((total, value) => total + value, 0)
}
