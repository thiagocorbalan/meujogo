import { Get, HttpCode, HttpStatus, Post } from "@nestjs/common"
import { AdminController } from "../../../http/admin-controller.decorator.js"
import { RequireRecentSignIn } from "../../../http/recent-sign-in.guard.js"

@AdminController("ping")
export class PingController {
  @Get()
  read() {
    return { ok: true }
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequireRecentSignIn()
  write() {
    return { ok: true }
  }
}
