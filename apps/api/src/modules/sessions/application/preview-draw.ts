import { drawTeams, type DrawMode } from "@meujogo/engines"
import { MAX_DRAW_QUEUE, MAX_DRAW_TEAM_PLAYERS } from "@meujogo/shared"
import type { GroupRole } from "../../../kernel/group-role.js"
import { idsOf, requireDrawFits, requireTeamCount } from "../domain/draw.js"
import { describeDraw, type DrawPreview } from "./draw-preview.js"
import type { DrawState, DrawStateLoader } from "./draw-state-loader.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
import { valueOf } from "./session-roster.js"
import { countPoolTeams } from "./team-count.js"
import { readTeamLabels } from "./team-labels.js"

const LIMITS = { teamPlayers: MAX_DRAW_TEAM_PLAYERS, queue: MAX_DRAW_QUEUE }

export interface DrawRequest {
  readonly mode: DrawMode
  /** The division that the balanced mode avoids. */
  readonly previousTeams: readonly (readonly string[])[]
}

/** Draws without saving: the teams live on the screen of who asked. */
export class PreviewDraw {
  constructor(
    private readonly states: DrawStateLoader,
    private readonly vests: VestSetReader,
    private readonly newSeed: () => number
  ) {}

  async execute(
    ref: SessionRef,
    role: GroupRole,
    request: DrawRequest
  ): Promise<DrawPreview> {
    const state = await this.states.load(ref)
    const teamCount = requireTeamCount(
      countPoolTeams(state.pool, state.session.config)
    )
    const labels = await readTeamLabels(this.vests, ref, teamCount)
    const { lineup, repeated } = this.draw(state, teamCount, request)
    return describeDraw(state, { lineup, labels, repeated, role })
  }

  private draw(
    { pool, rated, session: { config } }: DrawState,
    teamCount: number,
    { mode, previousTeams }: DrawRequest
  ) {
    const { drawable, waiting } = pool
    requireDrawFits(
      { drawable: drawable.length, waiting: waiting.length, teamCount },
      config,
      LIMITS
    )
    const { teams, queue, repeated } = drawTeams({
      mode,
      players: drawable.map(({ id }) => valueOf(rated, id)),
      teamCount,
      playersPerTeam: config.fieldPlayersPerTeam,
      leftovers:
        config.leftoverPolicy === "distribute" ? "distribute" : "queue",
      previousTeams,
      seed: this.newSeed(),
    })
    const lineup = {
      teams: teams.map(({ players }) => idsOf(players)),
      queue: idsOf([...queue, ...waiting]),
    }
    return { lineup, repeated }
  }
}
