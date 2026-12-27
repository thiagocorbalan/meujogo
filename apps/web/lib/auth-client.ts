import { emailOTPClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"
import { apiFetch } from "./api-client"
import { API_URL } from "./api-url"

export const authClient = createAuthClient({
  baseURL: API_URL,
  fetchOptions: { customFetchImpl: apiFetch },
  plugins: [emailOTPClient()],
})
