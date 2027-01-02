import type { FieldTeams, GoalkeeperRequest } from "@meujogo/engines"
import type { MatchPlan } from "../../domain/match-plan.js"
import type { SessionRef } from "../session-ref.js"
import type { TeamLabel } from "../team-labels.js"

export const SETUP_READER = Symbol("SetupReader")

export interface Setup {
  readonly firstMatch: FieldTeams
  readonly goalkeepers: readonly GoalkeeperRequest[]
}

export interface SetupReader {
  /** As it was saved: since then, someone may have left. `null` before that. */
  readSetup(ref: SessionRef): Promise<Setup | null>
}

export const SETUP_WRITER = Symbol("SetupWriter")

export interface TeamVest extends TeamLabel {
  readonly teamId: string
}

/** Every write needs the lock of the session. */
export interface SetupWriter {
  /** Two teams may trade their colors. */
  saveVests(ref: SessionRef, vests: readonly TeamVest[]): Promise<void>
  /** Takes the place of the previous one. */
  saveSetup(ref: SessionRef, setup: Setup): Promise<void>
  savePlan(ref: SessionRef, plan: MatchPlan): Promise<void>
}
