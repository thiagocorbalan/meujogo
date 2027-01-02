import { ImageQueueFullError } from "../../../kernel/image-errors.js"

/** One image at a time: a single decode can take hundreds of megabytes. */
export class ImageQueue {
  private pending = 0
  private last: Promise<unknown> = Promise.resolve()

  /** `maxPending` counts the image being processed. */
  constructor(private readonly maxPending: number) {}

  async add<Result>(work: () => Promise<Result>): Promise<Result> {
    if (this.pending >= this.maxPending) throw new ImageQueueFullError()
    this.pending += 1
    const result = this.last.then(work)
    this.last = result.then(
      () => undefined,
      () => undefined
    )
    try {
      return await result
    } finally {
      this.pending -= 1
    }
  }
}
