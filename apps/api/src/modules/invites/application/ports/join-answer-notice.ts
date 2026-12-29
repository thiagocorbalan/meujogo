export const JOIN_ANSWER_NOTICE = Symbol("JoinAnswerNotice")

export interface AnsweredPerson {
  readonly email: string
  readonly group: { readonly name: string; readonly slug: string }
}

/** Tells who asked to join. Neither waits for the delivery nor fails with it. */
export interface JoinAnswerNotice {
  approved(person: AnsweredPerson): void
  declined(person: AnsweredPerson): void
}
