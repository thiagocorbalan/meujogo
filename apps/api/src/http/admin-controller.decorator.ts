import { Controller, UseGuards, applyDecorators } from "@nestjs/common"
import { AdminThrottlerGuard } from "./admin-throttler.guard.js"
import { AdminGuard } from "./admin.guard.js"

/** The limit comes after the guard: a 429 to anyone else would reveal the route. */
export function AdminController(path: string) {
  return applyDecorators(
    Controller(`admin/${path}`),
    UseGuards(AdminGuard, AdminThrottlerGuard)
  )
}
