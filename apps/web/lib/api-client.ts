import { apiErrorSchema } from "@meujogo/shared"
import { API_URL } from "./api-url"

export const CONNECTION_ERROR_TEXT = "Sem conexão. Tenta de novo em instantes."

const WRITE_LIMIT_MS = 15_000
// A 5 MB photo on a weak mobile network takes longer than an ordinary write.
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

export async function apiGet<T>(path: string, schema: Schema<T>): Promise<T> {
  const response = await reach(() => fetch(`${API_URL}${path}`, { credentials: "include" }))
  if (!response.ok) throw await toApiError(response)
  return schema.parse(await response.json())
}

export async function apiWrite<T>(method: "POST" | "PATCH", path: string, schema: Schema<T>, body?: unknown): Promise<T> {
  const json = body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }
  const response = await send(path, { method, ...json })
  return schema.parse(await reach(() => response.json()))
}

export async function apiDelete(path: string): Promise<void> {
  await send(path, { method: "DELETE" })
}

export async function apiUpload<T>(path: string, file: File, schema: Schema<T>): Promise<T> {
  const body = new FormData()
  body.append("file", file)
  const response = await send(path, { method: "PUT", body }, UPLOAD_LIMIT_MS)
  return schema.parse(await reach(() => response.json()))
}

async function send(path: string, init: RequestInit, limitMs = WRITE_LIMIT_MS): Promise<Response> {
  const response = await reach(() =>
    fetch(`${API_URL}${path}`, { ...init, credentials: "include", signal: AbortSignal.timeout(limitMs) })
  )
  if (!response.ok) throw await toApiError(response)
  return response
}

/** What to tell the person: the API's own words, or that it could not be reached. */
export function errorText(error: unknown): string {
  return (error instanceof ApiError && error.message) || CONNECTION_ERROR_TEXT
}

/** `fetch` rejects with a bare `TypeError` when there is no connection. */
export async function reach<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    const isTimeout = error instanceof DOMException && error.name === "TimeoutError"
    throw error instanceof TypeError || isTimeout ? new NetworkError(error) : error
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null)
  const parsed = apiErrorSchema.safeParse(body)
  return parsed.success
    ? new ApiError(response.status, parsed.data.code, parsed.data.message)
    : new ApiError(response.status)
}
