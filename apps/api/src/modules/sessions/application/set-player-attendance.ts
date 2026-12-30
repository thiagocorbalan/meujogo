import { NotFoundError } from "../../../kernel/domain-error.js"
import type {
  AttendanceRequest,
  AttendanceStatus,
} from "../domain/attendance.js"
import type { ChangeAttendance } from "./change-attendance.js"
import type { PlayerRegistry } from "./ports/player-registry.js"
import type { SessionRef } from "./session-ref.js"

const REQUEST_OF_STATUS: Readonly<Record<AttendanceStatus, AttendanceRequest>> =
  {
    confirmed: "confirm",
    queued: "queue",
    injured: "injure",
    declined: "decline",
  }

/** Only for operators: the route is what keeps the others out. */
export class SetPlayerAttendance {
  constructor(
    private readonly attendance: ChangeAttendance,
    private readonly registry: Pick<PlayerRegistry, "lock">
  ) {}

  execute({
    groupId,
    sessionId,
    playerId,
    status,
    changedBy,
  }: SessionRef & {
    readonly playerId: string
    readonly status: AttendanceStatus
    readonly changedBy: string
  }): Promise<void> {
    return this.attendance.execute(
      {
        groupId,
        sessionId,
        actor: "operator",
        request: REQUEST_OF_STATUS[status],
        changedBy,
      },
      async () => {
        const locked = await this.registry.lock({ groupId, playerId })
        if (!locked) throw new NotFoundError()
        return locked
      }
    )
  }
}
