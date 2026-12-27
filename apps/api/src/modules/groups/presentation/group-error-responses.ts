import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  AccountNameRequiredError,
  GroupLimitReachedError,
  GroupsBusyError,
} from "../domain/create-group-errors.js"
import {
  IdentityBusyError,
  LowContrastError,
  SlugLimitReachedError,
  SlugTakenError,
} from "../domain/group-identity-errors.js"
import {
  InvalidDefaultVenueError,
  SettingsBusyError,
} from "../domain/group-settings-errors.js"

export const GROUP_ERROR_RESPONSES: DomainErrorResponses = {
  [new AccountNameRequiredError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Antes de criar o grupo, diga como te chamam.",
  },
  [new GroupLimitReachedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "O 2º grupo faz parte do plano Pro, que chega em breve",
  },
  [new GroupsBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando nos seus grupos agora. Tenta de novo.",
  },
  [new InvalidDefaultVenueError().code]: {
    status: HttpStatus.BAD_REQUEST,
    message: "Confira a quadra padrão e tente de novo.",
  },
  [new SettingsBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando na configuração agora. Tenta de novo.",
  },
  [new SlugTakenError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esse endereço já tem dono. Tenta outro.",
  },
  [new SlugLimitReachedError().code]: {
    status: HttpStatus.CONFLICT,
    message:
      "Esse grupo já trocou de endereço vezes demais. Fica com o atual ou volta para um antigo.",
  },
  [new LowContrastError("light", "").code]: {
    status: HttpStatus.BAD_REQUEST,
    message: (details) =>
      details?.background === "dark"
        ? "Essa cor some no fundo escuro. Que tal esta?"
        : "Essa cor some no fundo claro. Que tal esta?",
  },
  [new IdentityBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando na identidade agora. Tenta de novo.",
  },
}
