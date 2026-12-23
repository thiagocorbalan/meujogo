import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
} from "@nestjs/common"
import { BaseExceptionFilter } from "@nestjs/core"
import type { ApiError } from "@meujogo/shared"

interface JsonResponse {
  status(code: number): { json(body: unknown): void }
}

const INTERNAL_ERROR: ApiError = {
  code: "internal_error",
  message: "Algo deu errado do nosso lado. Tente de novo em instantes.",
}

@Catch()
export class UnexpectedErrorFilter extends BaseExceptionFilter {
  private readonly logger = new Logger("UnexpectedError")

  catch(error: unknown, host: ArgumentsHost): void {
    if (error instanceof HttpException) return super.catch(error, host)
    this.logger.error(describeWithoutMessage(error))
    host
      .switchToHttp()
      .getResponse<JsonResponse>()
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json(INTERNAL_ERROR)
  }
}

// Driver errors put query params (tokens, emails) in the message, so only the name and frames are logged.
function describeWithoutMessage(error: unknown): string {
  if (!(error instanceof Error)) return typeof error
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
  return [error.name, ...frames].join("\n")
}
