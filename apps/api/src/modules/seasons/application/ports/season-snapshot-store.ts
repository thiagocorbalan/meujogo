import type { SeasonRef } from "../../domain/season.js"
import type { SeasonNumbers } from "../season-line.js"

export const SEASON_SNAPSHOT_STORE = Symbol("SeasonSnapshotStore")

export interface SeasonSnapshot extends SeasonNumbers {
  /** `null` for who was not in the list without guests. */
  readonly position: number | null
  /** `null` for who was inactive. */
  readonly positionWithGuests: number | null
  readonly isChampion: boolean
  readonly elo: number
}

export interface SeasonSnapshotStore {
  listSnapshots(ref: SeasonRef): Promise<SeasonSnapshot[]>
  saveSnapshots(
    ref: SeasonRef,
    snapshots: readonly SeasonSnapshot[]
  ): Promise<void>
}
