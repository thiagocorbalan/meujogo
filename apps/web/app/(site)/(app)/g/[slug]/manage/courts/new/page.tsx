import type { Metadata } from "next"
import { NewCourtScreen } from "../../../../../../../../features/courts/court-screen"

export const metadata: Metadata = { title: "Nova quadra" }

export default function Page() {
  return <NewCourtScreen />
}
