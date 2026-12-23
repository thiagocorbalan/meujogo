export interface AuthenticatedUser {
  readonly id: string
  readonly name: string | null
  readonly email: string
  readonly image: string | null
}
