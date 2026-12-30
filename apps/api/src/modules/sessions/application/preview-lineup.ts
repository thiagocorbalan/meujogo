import type { GroupRole } from "../../../kernel/group-role.js"
import {
  idsOf,
  playersOf,
  requireCurrentPeople,
  requireSavedLineup,
  type Lineup,
} from "../domain/draw.js"
import { requireCurrentVersion } from "./draw-pool-loader.js"
import { describeDraw, type DrawPreview } from "./draw-preview.js"
import type { DrawStateLoader } from "./draw-state-loader.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
import { queueOf, teamsWithPlayers } from "./session-roster.js"
import { readTeamLabels } from "./team-labels.js"

export interface LineupOnScreen extends Lineup {
  /** Absent when the screen opens with the saved teams. */
  readonly attendanceVersion?: string | undefined
}

/** Describes the teams as they came, even with a size that cannot be saved. */
export class PreviewLineup {
  constructor(
    private readonly states: DrawStateLoader,
    private readonly vests: VestSetReader
  ) {}

  async execute(
    ref: SessionRef,
    role: GroupRole,
    { attendanceVersion, ...lineup }: LineupOnScreen
  ): Promise<DrawPreview> {
    const state = await this.states.load(ref)
    requireCurrentPeople([...lineup.teams.flat(), ...lineup.queue], {
      current: idsOf(playersOf(state.pool)),
      groupIds: idsOf(state.roster.players),
    })
    if (attendanceVersion === undefined) {
      requireSavedLineup(lineup, savedLineupOf(state.roster))
    } else {
      requireCurrentVersion(state, attendanceVersion)
    }
    const labels = await readTeamLabels(this.vests, ref, lineup.teams.length)
    return describeDraw(state, { lineup, labels, repeated: false, role })
  }
}

function savedLineupOf(roster: Roster): Lineup {
  return {
    teams: teamsWithPlayers(roster).map(({ players }) => idsOf(players)),
    queue: idsOf(queueOf(roster.players)),
  }
}
