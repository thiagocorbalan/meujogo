import Link from "next/link"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@meujogo/ui/components/ui/empty"

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col p-4">
      <Empty className="bg-transparent">
        <EmptyHeader>
          <EmptyTitle>
            <h1>Esta página não existe.</h1>
          </EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Link href="/" className={buttonVariants()}>
            Ir para o início
          </Link>
        </EmptyContent>
      </Empty>
    </main>
  )
}
