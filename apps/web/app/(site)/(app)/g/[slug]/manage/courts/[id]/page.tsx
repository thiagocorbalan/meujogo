import type { Metadata } from "next"
import { CourtScreen } from "../../../../../../../../features/courts/court-screen"

export const metadata: Metadata = { title: "Quadra" }

export default function Page() {
  return <CourtScreen />
}
