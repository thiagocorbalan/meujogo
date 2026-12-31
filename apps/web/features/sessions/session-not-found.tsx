import Link from "next/link"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { EmptyScreen } from "../group-shell/empty-screen"
import { tabPath } from "../group-shell/tabs"

export function SessionNotFound({ slug }: { slug: string }) {
  return (
    <EmptyScreen
      title="Não encontramos esse jogo."
      action={
        <Link href={tabPath(slug, "game")} replace prefetch={false} className={buttonVariants()}>
          Ir para a aba Jogo
        </Link>
      }
    />
  )
}
