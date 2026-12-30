import { apiErrorSchema } from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import { toDomainErrorResponse } from "../../../http/domain-error-response.js"
import {
  GoalkeeperLimitInGameError,
  GoalkeeperLimitReachedError,
} from "../domain/session-errors.js"
import { SESSION_ERROR_RESPONSES } from "./session-error-responses.js"

describe("a goal without room (RN-036)", () => {
  it("tells the edit of a player the limit and the day of the game, in São Paulo", () => {
    const startsAt = new Date("2027-01-06T01:30:00Z")
    const message =
      "O jogo de 05/01 já tem 2 goleiros confirmados, que é o máximo."

    const { status, body } = toDomainErrorResponse(
      new GoalkeeperLimitInGameError(2, startsAt),
      SESSION_ERROR_RESPONSES
    )

    expect(status).toBe(409)
    expect(apiErrorSchema.parse(body)).toEqual({
      code: "goalkeeper_limit_in_game",
      message,
      details: {
        limit: 2,
        startsAt: startsAt.toISOString(),
        fields: { position: [message] },
      },
    })
  })

  it("keeps the text of the attendance", () => {
    expect(
      toDomainErrorResponse(
        new GoalkeeperLimitReachedError(2),
        SESSION_ERROR_RESPONSES
      ).body.message
    ).toBe("Máximo de 2 goleiros.")
  })
})
