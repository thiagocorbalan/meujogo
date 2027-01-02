import { expect, test } from "vitest"
import { ApiError, NetworkError } from "./api-client"
import { mayHaveClosed } from "./closing-doubt"

test.each([
  ["got no answer", new NetworkError(), true],
  ["got an answer that is not of the API", new ApiError(502), true],
  ["the API failed to answer", new ApiError(500, "internal_error", "Algo deu errado."), true],
  ["found the session busy", new ApiError(503, "session_busy", "Tenta de novo."), false],
  ["found the seasons busy", new ApiError(503, "seasons_busy", "Tenta de novo."), false],
  ["was refused", new ApiError(409, "session_in_progress", "Tem jogo rolando."), false],
])("closing that %s", (_, error, may) => {
  expect(mayHaveClosed(error)).toBe(may)
})
