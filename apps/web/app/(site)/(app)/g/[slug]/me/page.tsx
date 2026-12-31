import type { Metadata } from "next"
import { EmptyScreen } from "../../../../../../features/group-shell/empty-screen"

export const metadata: Metadata = { title: "Perfil" }

export default function Page() {
  return <EmptyScreen title="Ainda não jogou." description="Seus números aparecem depois do primeiro jogo." />
}
