import { apiErrorSchema } from "@meujogo/shared"
import { API_URL } from "./api-url"

export const CONNECTION_ERROR_TEXT = "Sem conexão. Tenta de novo em instantes."

const LIMIT_MS = 15_000
// A 5 MB photo on a weak mobile network takes longer than an ordinary call.
const UPLOAD_LIMIT_MS = 60_000

interface Schema<T> {
  parse(value: unknown): T
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(status: number, code: string | null = null, message = "") {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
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

export async function apiWrite<T>(method: "POST" | "PATCH", path: string, schema: Schema<T>, body?: unknown): Promise<T> {
  const json = body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }
  const response = await send(path, { method, ...json })
  return readBody(response, schema)
}

export async function apiDelete(path: string): Promise<void> {
  await send(path, { method: "DELETE" })
}

export async function apiUpload<T>(path: string, file: File, schema: Schema<T>): Promise<T> {
  const body = new FormData()
  body.append("file", file)
  const response = await send(path, { method: "PUT", body }, UPLOAD_LIMIT_MS)
  return readBody(response, schema)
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

/** What to tell the person: the API's own words, or that it could not be reached. */
export function errorText(error: unknown): string {
  return (error instanceof ApiError && error.message) || CONNECTION_ERROR_TEXT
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
    ? new ApiError(response.status, parsed.data.code, parsed.data.message)
    : new ApiError(response.status)
}
