import type { SweepChampionPhotos } from "../application/sweep-champion-photos.js"

const DAY_MS = 24 * 60 * 60 * 1000

interface SweepLog {
  log(message: string): void
  warn(message: string): void
}

export class PhotoSweepTimer {
  private timer?: ReturnType<typeof setInterval>

  constructor(
    private readonly sweep: Pick<SweepChampionPhotos, "execute">,
    private readonly log: SweepLog
  ) {}

  /** Nobody waits for the sweep, and its failures end in the log. */
  start(): void {
    this.timer = setInterval(() => void this.run(), DAY_MS)
    this.timer.unref()
    void this.run()
  }

  stop(): void {
    clearInterval(this.timer)
  }

  private async run(): Promise<void> {
    try {
      const { deleted, unknown } = await this.sweep.execute()
      if (deleted > 0) {
        this.log.log(`Lost champion photos deleted: ${String(deleted)}`)
      }
      if (unknown > 0) {
        this.log.warn(
          `Champion photos of unknown sessions kept: ${String(unknown)}`
        )
      }
    } catch (error) {
      // The message of a driver error has the params of the query, and so the key.
      const reason = error instanceof Error ? error.name : typeof error
      this.log.warn(`Lost champion photos were not swept (${reason})`)
    }
  }
}
