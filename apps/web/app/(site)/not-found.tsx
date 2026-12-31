import Link from "next/link"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { EmptyScreen } from "../../features/group-shell/empty-screen"

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col p-4">
      <EmptyScreen
        level="h1"
        title="Esta página não existe."
        action={
          <Link href="/" className={buttonVariants()}>
            Ir para o início
          </Link>
        }
      />
    </main>
  )
}
