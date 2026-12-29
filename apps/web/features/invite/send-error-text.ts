import { ApiError } from "../../lib/api-client"

export function sendErrorText(error: Error): string {
  return (error instanceof ApiError && error.message) || "Não deu para salvar. Tenta de novo."
}
