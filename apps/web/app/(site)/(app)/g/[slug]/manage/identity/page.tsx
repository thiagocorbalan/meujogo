import type { Metadata } from "next"
import { IdentityScreen } from "../../../../../../../features/identity/identity-screen"

export const metadata: Metadata = { title: "Identidade" }

export default function Page() {
  return <IdentityScreen />
}
