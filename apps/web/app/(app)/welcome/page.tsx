import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { SignOutButton } from "../../../features/access/sign-out-button"

export default function Page() {
  return (
    <main className="flex min-h-svh flex-col p-4">
      <Empty className="bg-transparent">
        <EmptyHeader>
          <EmptyTitle>
            <h1>Bora montar o seu racha?</h1>
          </EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <SignOutButton />
        </EmptyContent>
      </Empty>
    </main>
  )
}
