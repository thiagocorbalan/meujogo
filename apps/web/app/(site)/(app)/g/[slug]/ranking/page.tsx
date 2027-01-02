import type { Metadata } from "next"
import { RankingTab } from "../../../../../../features/seasons/ranking-tab"

export const metadata: Metadata = { title: "Ranking" }

export default function Page() {
  return <RankingTab />
}
