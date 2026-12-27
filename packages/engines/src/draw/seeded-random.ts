const UINT32_RANGE = 2 ** 32
const WARM_UP_ROUNDS = 20

export interface SeededRandom {
  /** Uniform integer from 0 to `limit` - 1. */
  below(limit: number): number
  /** Fisher–Yates, on a copy. */
  shuffle<T>(items: readonly T[]): T[]
}

/** sfc32, seeded with every bit of a safe integer. */
export function seededRandom(seed: number): SeededRandom {
  let a = seed | 0
  let b = Math.floor(seed / UINT32_RANGE) | 0
  let c = 0x9e3779b9 | 0
  let counter = 1

  function nextUint32(): number {
    const result = (((a + b) | 0) + counter) | 0
    counter = (counter + 1) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (((c << 21) | (c >>> 11)) + result) | 0
    return result >>> 0
  }

  function below(limit: number): number {
    // Dropping the incomplete last block keeps the remainder unbiased.
    const usable = UINT32_RANGE - (UINT32_RANGE % limit)
    let value = nextUint32()
    while (value >= usable) value = nextUint32()
    return value % limit
  }

  function shuffle<T>(items: readonly T[]): T[] {
    const shuffled = [...items]
    for (let last = shuffled.length - 1; last > 0; last--) {
      const other = below(last + 1)
      const swapped = shuffled[last]
      shuffled[last] = shuffled[other]
      shuffled[other] = swapped
    }
    return shuffled
  }

  for (let round = 0; round < WARM_UP_ROUNDS; round++) nextUint32()
  return { below, shuffle }
}
