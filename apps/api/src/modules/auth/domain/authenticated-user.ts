export interface AuthenticatedUser {
  readonly id: string
  readonly name: string
  readonly email: string
  readonly image: string | null
}
