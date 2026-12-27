export const FORGET_SESSION = Symbol("ForgetSession")

export interface ForgetSession {
  /** The `Set-Cookie` values that take the session out of the browser. */
  execute(headers: Headers): Promise<readonly string[]>
}
