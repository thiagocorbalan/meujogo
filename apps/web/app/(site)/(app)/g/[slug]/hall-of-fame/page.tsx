import type { Metadata } from "next"
import { HallOfFameScreen } from "../../../../../../features/hall-of-fame/hall-of-fame-screen"

export const metadata: Metadata = { title: "Hall da Fama" }

export default function Page() {
  return <HallOfFameScreen />
}
