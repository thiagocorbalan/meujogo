import type { AuthenticateRequest } from "../../../kernel/authenticate-request.js"
import {
  NotFoundError,
  UnauthenticatedError,
} from "../../../kernel/domain-error.js"
import type { AuthorizeGroupMember } from "../../../kernel/group-access.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { LiveChannel, LiveListener, LiveSeat } from "./live-channel.js"
import type { LiveHub } from "./live-hub.js"
import type { SessionDirectory } from "./ports/session-directory.js"

/** The one who opens the channel needs it, and has to keep it. */
export const LISTENER_ROLE: GroupRole = "player"

export interface ListenRequest extends LiveSeat {
  readonly slug: string
  /** The ones that opened the channel, where the login is read again. */
  readonly headers: Headers
}

export type OpenChannel = (listener: LiveListener) => LiveChannel

export class ListenToSession {
  constructor(
    private readonly sessions: SessionDirectory,
    private readonly hub: LiveHub,
    private readonly confirmAuthentication: AuthenticateRequest,
    private readonly authorizeGroupMember: AuthorizeGroupMember
  ) {}

  /** Takes a place only when the answer is called: until then there is nothing to give back. */
  async execute({
    slug,
    headers,
    ...seat
  }: ListenRequest): Promise<OpenChannel> {
    if (!(await this.sessions.has(seat))) throw new NotFoundError()
    return (listener) =>
      this.hub.open(seat, listener, () =>
        this.confirm({ ...seat, slug, headers })
      )
  }

  private async confirm({
    slug,
    headers,
    groupId,
    userId,
  }: ListenRequest): Promise<void> {
    const user = await this.confirmAuthentication.execute(headers)
    if (user.id !== userId) throw new UnauthenticatedError()
    const access = await this.authorizeGroupMember.execute({
      slug,
      userId,
      minimumRole: LISTENER_ROLE,
    })
    if (access.groupId !== groupId) throw new NotFoundError()
  }
}
