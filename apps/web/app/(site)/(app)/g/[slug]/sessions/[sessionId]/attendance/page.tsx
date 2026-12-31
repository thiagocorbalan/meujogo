import type { Metadata } from "next"
import { AttendanceScreen } from "../../../../../../../../features/match/ui/attendance-screen"

export const metadata: Metadata = { title: "Presença" }

export default function Page() {
  return <AttendanceScreen />
}
