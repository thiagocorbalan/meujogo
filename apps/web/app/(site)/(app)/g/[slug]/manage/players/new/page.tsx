import type { Metadata } from "next"
import { PlayersBatchScreen } from "../../../../../../../../features/players/players-batch-screen"

export const metadata: Metadata = { title: "Quem joga?" }

export default function Page() {
  return <PlayersBatchScreen />
}
