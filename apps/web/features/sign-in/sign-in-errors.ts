import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"

export type SignInFailure = {
  kind: "invalid_email" | "google" | "banned" | "network" | "wrong_code" | "dead_code" | "other"
  text: string
}

export const INVALID_EMAIL: SignInFailure = {
  kind: "invalid_email",
  text: "Esse e-mail não parece certo. Confere?",
}
export const NO_CONNECTION: SignInFailure = { kind: "network", text: CONNECTION_ERROR_TEXT }

const GOOGLE_FAILED: SignInFailure = { kind: "google", text: "Não deu para entrar com o Google. Tenta de novo." }
const BANNED: SignInFailure = { kind: "banned", text: "Esta conta não pode entrar no Meu Jogo." }
const DEAD_CODE: SignInFailure = { kind: "dead_code", text: "Esse código venceu. Pede outro." }

const FAILURES_BY_CODE = new Map<string, SignInFailure>([
  ["invalid_email", INVALID_EMAIL],
  ["banned", BANNED],
  ["banned_user", BANNED],
  ["invalid_sign_in_code", { kind: "wrong_code", text: "Código errado. Confere e digita de novo." }],
  ["sign_in_code_expired", DEAD_CODE],
  ["too_many_sign_in_attempts", DEAD_CODE],
])

/** Reads what a Better Auth call threw or returned in `error`. */
export function signInFailure(error: unknown): SignInFailure {
  if (gotNoAnswer(error)) return NO_CONNECTION
  const { code, message } = error as { code?: unknown; message?: unknown }
  const known = typeof code === "string" ? FAILURES_BY_CODE.get(code.toLowerCase()) : undefined
  if (known) return known
  return typeof message === "string" && message ? { kind: "other", text: message } : NO_CONNECTION
}

export function googleFailure(error: unknown): SignInFailure {
  return gotNoAnswer(error) ? NO_CONNECTION : GOOGLE_FAILED
}

/** Reads the `error` parameter that the return from Google adds to the query; its value is never shown. */
export function failureFromUrl(search: string): SignInFailure | null {
  const code = new URLSearchParams(search).get("error")
  if (code === null) return null
  return FAILURES_BY_CODE.get(code.toLowerCase()) === BANNED ? BANNED : GOOGLE_FAILED
}

/** The API answers with a plain object; an exception means the call broke before that. */
function gotNoAnswer(error: unknown): boolean {
  return error instanceof Error || error instanceof DOMException || typeof error !== "object" || error === null
}
