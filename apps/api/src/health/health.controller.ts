import { Controller, Get } from "@nestjs/common"
import { healthResponseSchema, type HealthResponse } from "@meujogo/shared"
import { DatabaseHealthIndicator } from "../db/database-health.indicator.js"

@Controller("health")
export class HealthController {
  constructor(private readonly databaseHealth: DatabaseHealthIndicator) {}

  @Get()
  async check(): Promise<HealthResponse> {
    const isUp = await this.databaseHealth.ping()
    return healthResponseSchema.parse({
      status: "ok",
      db: isUp ? "up" : "down",
    })
  }
}
