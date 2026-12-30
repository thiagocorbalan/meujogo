import type { Metadata } from "next"
import { AttendanceScreen } from "../../../../../../../features/sessions/attendance-screen"

export const metadata: Metadata = { title: "Presença" }

export default function Page() {
  return <AttendanceScreen />
}
