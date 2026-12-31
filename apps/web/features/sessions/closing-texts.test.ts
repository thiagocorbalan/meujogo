import { describe, expect, test } from "vitest"
import { AccountNotConfirmedError } from "../../lib/account-errors"
import { ApiError, NetworkError } from "../../lib/api-client"
import { championsText, closingFailureText } from "./closing-texts"
import { sessionTeamsOf } from "./test-support"

describe("who won", () => {
  const [yellow, red, black] = sessionTeamsOf([], [], [])

  test.each([
    [[red!], "Campeão: Time Vermelho"],
    [[red!, black!], "Cocampeões: Vermelho e Preto"],
    [[yellow!, red!, black!], "Cocampeões: Amarelo, Vermelho e Preto"],
  ])("%#", (champions, text) => {
    expect(championsText(champions)).toBe(text)
  })
})

describe("why it was not closed", () => {
  const NOTHING_SAVED = "Não deu para encerrar. Nada foi aplicado. Tenta de novo."
  const MAYBE_CLOSED = "Não deu para confirmar se a sessão foi encerrada. Tenta de novo."

  test.each([
    ["was not even sent", new AccountNotConfirmedError(), NOTHING_SAVED],
    ["found the session busy", new ApiError(503, "session_busy", "Tenta de novo."), NOTHING_SAVED],
    ["got no answer", new NetworkError(), MAYBE_CLOSED],
    ["got an answer that is not of the API", new ApiError(502), MAYBE_CLOSED],
    ["the API failed to answer, maybe after saving", new ApiError(500, "internal_error", "Algo deu errado."), MAYBE_CLOSED],
    ["was refused", new ApiError(403, "only_admin_before_limit", "Só o admin encerra."), null],
  ])("a try that %s", (_, error, text) => {
    expect(closingFailureText(error, { isInDoubt: false })).toBe(text)
  })

  test.each([
    ["was not even sent", new AccountNotConfirmedError(), MAYBE_CLOSED],
    ["found the session busy, maybe with the try before", new ApiError(503, "session_busy", "Tenta de novo."), MAYBE_CLOSED],
    ["was refused", new ApiError(403, "only_admin_before_limit", "Só o admin encerra."), null],
  ])("with an earlier try in doubt, one that %s", (_, error, text) => {
    expect(closingFailureText(error, { isInDoubt: true })).toBe(text)
  })
})
