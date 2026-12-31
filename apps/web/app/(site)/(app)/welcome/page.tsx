import type { Metadata } from "next"
import { WelcomeScreen } from "../../../../features/onboarding/welcome-screen"

export const metadata: Metadata = { title: "Sem grupo" }

export default function Page() {
  return <WelcomeScreen />
}
