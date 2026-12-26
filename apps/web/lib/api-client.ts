import { apiErrorSchema } from "@meujogo/shared"
import { API_URL } from "./api-url"

export const CONNECTION_ERROR_TEXT = "Sem conexão. Tenta de novo em instantes."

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

/** `fetch` rejects with a bare `TypeError` when there is no connection. */
export async function reach<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    throw error instanceof TypeError ? new NetworkError(error) : error
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null)
  const parsed = apiErrorSchema.safeParse(body)
  return parsed.success
    ? new ApiError(response.status, parsed.data.code, parsed.data.message)
    : new ApiError(response.status)
}
