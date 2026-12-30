import type { GroupRole } from "../../../kernel/group-role.js"
import { requireCurrentPeople, type Lineup } from "../domain/draw.js"
import { idsOf, playersOf } from "./draw-pool-reader.js"
import { describeDraw, type DrawPreview } from "./draw-preview.js"
import type { DrawStateReader } from "./draw-state-reader.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
import { readTeamLabels } from "./team-labels.js"

/** Describes the teams as they came, even with a size that cannot be saved. */
export class PreviewLineup {
  constructor(
    private readonly states: DrawStateReader,
    private readonly vests: VestSetReader
  ) {}

  async execute(
    ref: SessionRef,
    role: GroupRole,
    lineup: Lineup
  ): Promise<DrawPreview> {
    const state = await this.states.read(ref)
    requireCurrentPeople([...lineup.teams.flat(), ...lineup.queue], {
      current: idsOf(playersOf(state.pool)),
      groupIds: idsOf(state.roster.players),
    })
    const labels = await readTeamLabels(this.vests, ref, lineup.teams.length)
    return describeDraw(state, { lineup, labels, repeated: false, role })
  }
}
