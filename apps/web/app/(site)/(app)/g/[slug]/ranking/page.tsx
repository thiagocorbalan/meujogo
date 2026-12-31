import type { Metadata } from "next"
import { EmptyScreen } from "../../../../../../features/group-shell/empty-screen"

export const metadata: Metadata = { title: "Ranking" }

export default function Page() {
  return <EmptyScreen title="Nenhum jogo nesta temporada ainda." />
}
