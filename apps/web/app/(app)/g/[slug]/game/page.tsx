import type { Metadata } from "next"
import { EmptyScreen } from "../../../../../features/group-shell/empty-screen"

export const metadata: Metadata = { title: "Jogo" }

export default function Page() {
  return <EmptyScreen title="Nenhum jogo marcado" description="Quando o organizador marcar o jogo, ele aparece aqui." />
}
