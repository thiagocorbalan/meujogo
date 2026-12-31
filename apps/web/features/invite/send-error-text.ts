import { ApiError, NOT_SAVED_TEXT } from "../../lib/api-client"

export function sendErrorText(error: Error): string {
  return (error instanceof ApiError && error.message) || NOT_SAVED_TEXT
}
