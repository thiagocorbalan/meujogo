import { Suspense } from "react"
import type { Metadata } from "next"
import { NewGroupScreen } from "../../../../features/onboarding/new-group-screen"

export const metadata: Metadata = { title: "Novo grupo" }

export default function Page() {
  return (
    // The step in the address is only known in the browser.
    <Suspense>
      <NewGroupScreen />
    </Suspense>
  )
}
