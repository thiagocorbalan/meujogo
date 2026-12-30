import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { AttendanceActor } from "../domain/attendance.js"

export function actorOf(role: GroupRole): AttendanceActor {
  return hasMinimumRole(role, "moderator") ? "operator" : "self"
}
