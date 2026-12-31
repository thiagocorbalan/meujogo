import { apiErrorSchema, SENDER_ACCOUNT_HEADER } from "@meujogo/shared"
import { ACCOUNT_CHANGED_TEXT, AccountChangedError, AccountNotConfirmedError } from "./account-errors"
import { API_URL } from "./api-url"

export const CONNECTION_ERROR_TEXT = "Sem conexão. Tenta de novo em instantes."
export const NOT_SAVED_TEXT = "Não deu para salvar. Tenta de novo."
export const SESSION_OVER_TEXT = "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo."

const LIMIT_MS = 15_000
// A 5 MB photo on a weak mobile network takes longer than an ordinary call.
const UPLOAD_LIMIT_MS = 60_000
/** The person tapped, and waits to know whether it worked. */
const REACH_LIMIT_MS = 5_000

interface Schema<T> {
  parse(value: unknown): T
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string | null
  readonly details: Readonly<Record<string, unknown>>

  constructor(status: number, code: string | null = null, message = "", details: Record<string, unknown> = {}) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.details = details
  }
}

export class NetworkError extends Error {
  constructor(cause?: unknown) {
    super("The API could not be reached", { cause })
    this.name = "NetworkError"
  }
}

/** The API was reachable, or seemed to be, and did not answer in time. */
export class ApiTimeoutError extends NetworkError {
  constructor(cause?: unknown) {
    super(cause)
    this.name = "ApiTimeoutError"
  }
}

export async function apiGet<T>(path: string, schema: Schema<T>): Promise<T> {
  return readBody(await send(path), schema)
}

type WriteMethod = "POST" | "PATCH" | "PUT" | "DELETE"

export async function apiWrite<T>(method: WriteMethod, path: string, schema: Schema<T>, body?: unknown): Promise<T> {
  return readBody(await send(path, { method, ...jsonOf(body) }), schema)
}

export type Sender = {
  accountId: string
  /** Rejects when the session is not of that account. */
  confirm: () => Promise<void>
}

/** Names the account that asked, and rejects as `confirm` does when the API finds out that the session is of another one. */
export async function apiWriteAs<T>(
  { accountId, confirm }: Sender,
  method: WriteMethod,
  path: string,
  schema: Schema<T>,
  body?: unknown,
  limitMs?: number
): Promise<T> {
  const { headers, ...init } = jsonOf(body)
  const signed = { method, ...init, headers: { ...headers, [SENDER_ACCOUNT_HEADER]: accountId } }
  try {
    return await readBody(await send(path, signed, limitMs), schema)
  } catch (error) {
    if (codeOf(error) !== "sender_changed") throw error
    await confirm()
    // The same account is back since then.
    throw new AccountNotConfirmedError(error)
  }
}

/** For a write that the API answers without a body. */
export async function apiPost(path: string, body?: unknown): Promise<void> {
  await send(path, { method: "POST", ...jsonOf(body) })
}

export async function apiDelete(path: string, body?: unknown): Promise<void> {
  await send(path, { method: "DELETE", ...jsonOf(body) })
}

export async function apiUpload<T>(path: string, file: File, schema: Schema<T>): Promise<T> {
  const body = new FormData()
  body.append("file", file)
  const response = await send(path, { method: "PUT", body }, UPLOAD_LIMIT_MS)
  return readBody(response, schema)
}

function jsonOf(body: unknown): { body?: string; headers?: Record<string, string> } {
  return body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }
}

async function send(path: string, init?: RequestInit, limitMs?: number): Promise<Response> {
  const response = await reach(() => apiFetch(`${API_URL}${path}`, init, limitMs))
  if (!response.ok) throw await toApiError(response)
  return response
}

async function readBody<T>(response: Response, schema: Schema<T>): Promise<T> {
  const body: unknown = await reach(() => response.json())
  return schema.parse(body)
}

/** `fetch` with the session cookie and a time limit, which also covers reading the body. */
export function apiFetch(input: RequestInfo | URL, init: RequestInit = {}, limitMs = LIMIT_MS): Promise<Response> {
  const controller = new AbortController()
  // `AbortSignal.any` would do this, but Safari only has it since 17.4.
  const cancel = () => controller.abort(init.signal?.reason)
  if (init.signal?.aborted) cancel()
  init.signal?.addEventListener("abort", cancel)
  setTimeout(() => controller.abort(new DOMException("The API took too long", "TimeoutError")), limitMs)
  return fetch(input, { ...init, credentials: "include", signal: controller.signal })
}

/** Whether anything answers, which the browser alone does not know: a Wi-Fi without internet counts as a connection. */
export async function isApiReachable(): Promise<boolean> {
  try {
    await apiFetch(`${API_URL}/health`, { cache: "no-store" }, REACH_LIMIT_MS)
    return true
  } catch {
    return false
  }
}

/** What to tell the person: the API's own words, that the session is over, that it did not save, or that it could not be reached. */
export function errorText(error: unknown): string {
  if (error instanceof AccountChangedError) return ACCOUNT_CHANGED_TEXT
  if (error instanceof ApiError && error.message) return error.message
  // Refused for being of another account, and the same one is back.
  if (error instanceof AccountNotConfirmedError && codeOf(error.cause) === "sender_changed") return NOT_SAVED_TEXT
  return isSessionOver(error) ? SESSION_OVER_TEXT : CONNECTION_ERROR_TEXT
}

/** The first text the API refused each field with, by its path in the body: `vestSet.2.name`. */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  const fields = error instanceof ApiError ? error.details.fields : null
  if (typeof fields !== "object" || fields === null) return {}
  return Object.fromEntries(
    Object.entries(fields).flatMap(([field, texts]: [string, unknown]) => {
      const text: unknown = Array.isArray(texts) ? texts[0] : null
      return typeof text === "string" ? [[field, text]] : []
    })
  )
}

/** Without an answer from the API itself, what was sent may have been written: repeating it could duplicate it. */
export function mayHaveBeenWritten(error: Error): boolean {
  if (error instanceof AccountNotConfirmedError) return false
  return !(error instanceof ApiError && error.code !== null)
}

export function codeOf(error: unknown): string | null {
  return error instanceof ApiError ? error.code : null
}

export function isSessionOver(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}

/** Nothing answered, also when it was only to find out who is signed in. */
export function isUnreachable(error: unknown): boolean {
  return causeOf(error) instanceof NetworkError
}

/** Nothing answered, or what did could not tell anything. A refusal is an answer. */
export function isOutOfService(error: unknown): boolean {
  const cause = causeOf(error)
  return isUnreachable(cause) || (cause instanceof ApiError && cause.status >= 500)
}

function causeOf(error: unknown): unknown {
  return error instanceof AccountNotConfirmedError ? error.cause : error
}

/** Turns what `fetch` rejects with into the errors of this module: a bare `TypeError` means no connection. */
export async function reach<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    if (error instanceof TypeError) throw new NetworkError(error)
    if (error instanceof DOMException && error.name === "TimeoutError") throw new ApiTimeoutError(error)
    throw error
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null)
  const parsed = apiErrorSchema.safeParse(body)
  return parsed.success
    ? new ApiError(response.status, parsed.data.code, parsed.data.message, parsed.data.details)
    : new ApiError(response.status)
}
