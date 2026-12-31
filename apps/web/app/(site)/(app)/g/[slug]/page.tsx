import type { Metadata } from "next"
import { EmptyScreen } from "../../../../../features/group-shell/empty-screen"

export const metadata: Metadata = { title: "Início" }

export default function Page() {
  return <EmptyScreen title="Nenhuma sessão ainda" description="Quando o organizador marcar o jogo, ele aparece aqui." />
}
