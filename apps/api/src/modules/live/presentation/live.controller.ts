import {
  Controller,
  Param,
  Req,
  Sse,
  UseGuards,
  type MessageEvent,
} from "@nestjs/common"
import { Throttle, seconds } from "@nestjs/throttler"
import { liveUpdateSchema, type LiveUpdate } from "@meujogo/shared"
import type { IncomingMessage } from "node:http"
import { Observable } from "rxjs"
import { AccountThrottlerGuard } from "../../../http/account-throttler.guard.js"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { toWebHeaders } from "../../../http/web-headers.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import {
  LISTENER_ROLE,
  ListenToSession,
  type OpenChannel,
} from "../application/listen-to-session.js"
import type { LiveMessage } from "../application/live-channel.js"

const OPENINGS_PER_MINUTE = 60

/** Who does not read is dropped, and reads everything again when it comes back. */
const MAX_PENDING_CHARACTERS = 8 * 1024

@Controller("groups/:slug/sessions/:sessionId")
export class LiveController {
  constructor(private readonly listenToSession: ListenToSession) {}

  @Sse("events", { maxPendingDataLength: MAX_PENDING_CHARACTERS })
  @Throttle({ default: { ttl: seconds(60), limit: OPENINGS_PER_MINUTE } })
  // Above the role: decorators apply from the bottom up, and the limit counts per account.
  @UseGuards(AccountThrottlerGuard)
  @RequireGroupRole(LISTENER_ROLE)
  async listen(
    @CurrentGroup() { groupId, slug }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Req() request: IncomingMessage
  ): Promise<Observable<MessageEvent>> {
    const open = await this.listenToSession.execute({
      groupId,
      sessionId,
      userId,
      slug,
      headers: toWebHeaders(request),
    })
    return messagesOf(open)
  }
}

/** Opens with the subscription and closes with it, however it ends. */
function messagesOf(open: OpenChannel): Observable<MessageEvent> {
  return new Observable((subscriber) => {
    const channel = open({
      receive: (message) => subscriber.next(toEvent(message)),
      end: () => subscriber.complete(),
    })
    return () => channel.close()
  })
}

/** Always with data: the browser does not deliver an event without it. */
function toEvent(message: LiveMessage): MessageEvent {
  if (message.type !== "update") return { type: message.type, data: {} }
  const { type, changes, matchId } = message
  const update: LiveUpdate = { changes: [...changes], matchId }
  return { type, data: liveUpdateSchema.parse(update) }
}
