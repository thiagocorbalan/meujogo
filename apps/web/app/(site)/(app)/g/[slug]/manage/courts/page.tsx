import type { Metadata } from "next"
import { CourtsScreen } from "../../../../../../../features/courts/courts-screen"

export const metadata: Metadata = { title: "Quadras" }

export default function Page() {
  return <CourtsScreen />
}
