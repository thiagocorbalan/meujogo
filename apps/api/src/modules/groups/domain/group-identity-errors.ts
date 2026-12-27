import { DomainError } from "../../../kernel/domain-error.js"

export class SlugTakenError extends DomainError {
  readonly code = "slug_taken"
  override readonly details = {
    fields: { slug: ["Esse endereço já tem dono. Tenta outro."] },
  }
}

export class SlugLimitReachedError extends DomainError {
  readonly code = "slug_limit_reached"
  override readonly details = {
    fields: {
      slug: [
        "Esse grupo já trocou de endereço vezes demais. Fica com o atual ou volta para um antigo.",
      ],
    },
  }
}

const FADED_TEXT = {
  light: "Essa cor some no fundo claro. Que tal esta?",
  dark: "Essa cor some no fundo escuro. Que tal esta?",
} as const

export class LowContrastError extends DomainError {
  readonly code = "low_contrast"
  override readonly details: {
    readonly fields: { readonly accentColor: readonly string[] }
    readonly background: "light" | "dark"
    readonly suggestedColor: string
  }

  constructor(background: "light" | "dark", suggestedColor: string) {
    super()
    const fields = { accentColor: [FADED_TEXT[background]] }
    this.details = { fields, background, suggestedColor }
  }
}

export class IdentityBusyError extends DomainError {
  readonly code = "identity_busy"
}
