import { describe, expect, it } from "vitest"
import {
  ImageQueueFullError,
  InvalidImageError,
} from "../../../kernel/image-errors.js"
import type { ImageProcessor } from "../application/ports/image-processor.js"
import { ImageQueue } from "./image-queue.js"
import { QueuedImageProcessor } from "./queued-image-processor.js"

const image = (id: number) => new Uint8Array([id])

/** Holds each image until the test finishes or refuses it. */
class ManualProcessor implements ImageProcessor {
  readonly started: number[] = []
  private resolve: ((content: Uint8Array) => void) | undefined
  private reject: ((error: Error) => void) | undefined

  process(content: Uint8Array) {
    this.started.push(Number(content[0]))
    return new Promise<Uint8Array>((resolve, reject) => {
      this.resolve = resolve
      this.reject = reject
    })
  }

  async finish() {
    this.resolve?.(image(0))
    await flush()
  }

  async refuse() {
    this.reject?.(new InvalidImageError())
    await flush()
  }
}

const flush = () => new Promise((resolve) => setImmediate(resolve))

describe("QueuedImageProcessor", () => {
  it("processes one image at a time, in order", async () => {
    const processor = new ManualProcessor()
    const queue = new QueuedImageProcessor(processor, new ImageQueue(3))
    const all = Promise.all([1, 2, 3].map((id) => queue.process(image(id))))
    await flush()

    expect(processor.started).toEqual([1])
    await processor.finish()
    expect(processor.started).toEqual([1, 2])
    await processor.finish()
    await processor.finish()
    await expect(all).resolves.toHaveLength(3)
  })

  it("refuses what does not fit and keeps what is already in", async () => {
    const processor = new ManualProcessor()
    const queue = new QueuedImageProcessor(processor, new ImageQueue(2))
    const all = Promise.all([1, 2].map((id) => queue.process(image(id))))

    await expect(queue.process(image(3))).rejects.toBeInstanceOf(
      ImageQueueFullError
    )
    await flush()
    await processor.finish()
    await processor.finish()
    await all
    expect(processor.started).toEqual([1, 2])
  })

  it("moves on after an invalid image and frees its place", async () => {
    const processor = new ManualProcessor()
    const queue = new QueuedImageProcessor(processor, new ImageQueue(1))
    const refused = expect(queue.process(image(1))).rejects.toBeInstanceOf(
      InvalidImageError
    )
    await flush()
    await processor.refuse()
    await refused

    const next = queue.process(image(2))
    await flush()
    await processor.finish()
    await expect(next).resolves.toEqual(image(0))
  })

  it("shares the turn and the limit between the processors of the same queue", async () => {
    const [squares, photos] = [new ManualProcessor(), new ManualProcessor()]
    const queue = new ImageQueue(2)
    const square = new QueuedImageProcessor(squares, queue)
    const photo = new QueuedImageProcessor(photos, queue)
    const all = Promise.all([square.process(image(1)), photo.process(image(2))])

    await expect(photo.process(image(3))).rejects.toBeInstanceOf(
      ImageQueueFullError
    )
    await flush()
    expect([squares.started, photos.started]).toEqual([[1], []])
    await squares.finish()
    expect(photos.started).toEqual([2])
    await photos.finish()
    await all
  })
})
