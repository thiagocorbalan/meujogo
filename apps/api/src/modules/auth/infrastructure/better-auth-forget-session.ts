import type { ForgetSession } from "../../../kernel/forget-session.js"

export interface SignOutApi {
  signOut(input: {
    headers: Headers
    returnHeaders: true
  }): Promise<{ headers: Headers }>
}

export class BetterAuthForgetSession implements ForgetSession {
  constructor(private readonly api: SignOutApi) {}

  async execute(headers: Headers): Promise<readonly string[]> {
    const signedOut = await this.api.signOut({ headers, returnHeaders: true })
    return signedOut.headers.getSetCookie()
  }
}
