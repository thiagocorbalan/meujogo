import { Get, HttpCode, HttpStatus, Post } from "@nestjs/common"
import { adminPingSchema, type AdminPing } from "@meujogo/shared"
import { AdminController } from "../../../http/admin-controller.decorator.js"
import { AuditedAction } from "../../../http/audited-action.decorator.js"
import { RequireRecentSignIn } from "../../../http/recent-sign-in.guard.js"

@AdminController("ping")
export class PingController {
  @Get()
  read(): AdminPing {
    return adminPingSchema.parse({ ok: true })
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequireRecentSignIn()
  @AuditedAction({
    action: "admin.ping",
    target: { type: "platform", id: "ping" },
  })
  write(): AdminPing {
    return adminPingSchema.parse({ ok: true })
  }
}
