import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common"
import type { ApiError } from "@meujogo/shared"
import { INTERNAL_ERROR, apiErrorForStatus } from "./http-error.js"

interface JsonResponse {
  status(code: number): { json(body: unknown): void }
}

@Catch()
export class UnexpectedErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger("UnexpectedError")

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<JsonResponse>()
    if (error instanceof HttpException) {
      const status = error.getStatus()
      return send(response, status, apiErrorForStatus(status))
    }
    this.logger.error(describeWithoutMessage(error))
    send(response, HttpStatus.INTERNAL_SERVER_ERROR, INTERNAL_ERROR)
  }
}

function send(response: JsonResponse, status: number, body: ApiError): void {
  response.status(status).json(body)
}

// Driver errors put query params (tokens, emails) in the message, so only the name and frames are logged.
function describeWithoutMessage(error: unknown): string {
  if (!(error instanceof Error)) return typeof error
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
  return [error.name, ...frames].join("\n")
}
