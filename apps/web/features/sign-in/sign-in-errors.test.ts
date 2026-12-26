import { describe, expect, test } from "vitest"
import { NetworkError } from "../../lib/api-client"
import { failureFromUrl, googleFailure, signInFailure } from "./sign-in-errors"

const OFFLINE = "Sem conexão. Tenta de novo em instantes."
const GOOGLE = "Não deu para entrar com o Google. Tenta de novo."
const BANNED = "Esta conta não pode entrar no Meu Jogo."

describe("signInFailure", () => {
  test.each([
    ["invalid_email", "invalid_email", "Esse e-mail não parece certo. Confere?"],
    ["banned", "banned", BANNED],
    ["BANNED_USER", "banned", BANNED],
    ["invalid_sign_in_code", "wrong_code", "Código errado. Confere e digita de novo."],
    ["sign_in_code_expired", "dead_code", "Esse código venceu. Pede outro."],
    ["too_many_sign_in_attempts", "dead_code", "Esse código venceu. Pede outro."],
  ])("RN-150, RN-210: reads the code %s", (code, kind, text) => {
    expect(signInFailure({ status: 400, code, message: "Texto da API." })).toEqual({ kind, text })
  })

  test.each(["rate_limited", "sign_in_code_rate_limited", "internal_error"])(
    "shows the message of the API for %s",
    (code) => {
      expect(signInFailure({ status: 429, code, message: "Espere um pouco." })).toEqual({
        kind: "other",
        text: "Espere um pouco.",
      })
    }
  )

  test.each([
    ["TypeError", new TypeError("Failed to fetch")],
    ["NetworkError", new NetworkError()],
    ["a timeout", new DOMException("The API took too long", "TimeoutError")],
    ["a browser error, whose English message must not show", new SyntaxError("Unexpected token")],
    ["an error without a message", { status: 502 }],
    ["an error with an empty message", { status: 502, message: "" }],
  ])("reads %s as no connection", (_, error) => {
    expect(signInFailure(error)).toEqual({ kind: "network", text: OFFLINE })
  })
})

describe("googleFailure", () => {
  test("uses the Google text for an answer of the API", () => {
    expect(googleFailure({ status: 500, message: "Texto da API." })).toEqual({ kind: "google", text: GOOGLE })
  })

  test("keeps the network text without a connection", () => {
    expect(googleFailure(new TypeError("Failed to fetch"))).toEqual({ kind: "network", text: OFFLINE })
  })
})

describe("failureFromUrl", () => {
  test("is empty without the parameter", () => {
    expect(failureFromUrl("")).toBeNull()
    expect(failureFromUrl("?next=%2Fg%2Fracha")).toBeNull()
  })

  test.each(["?error=access_denied", "?error=%3Cb%3Eoi", "?error=", "?error=invalid_email", "?next=%2Fg&error=a"])("reads %j as a Google failure", (value) => {
    expect(failureFromUrl(value)).toEqual({ kind: "google", text: GOOGLE })
  })

  test.each(["?error=banned", "?error=BANNED_USER"])("RN-210: reads %s as a banned account", (value) => {
    expect(failureFromUrl(value)).toEqual({ kind: "banned", text: BANNED })
  })
})
