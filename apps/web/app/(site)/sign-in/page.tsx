import { AccessGate } from "../../../features/access/access-gate"
import { signInDestination } from "../../../features/access/safe-next-path"
import { SignInEntry } from "../../../features/sign-in/sign-in-entry"
import { SignInLoading } from "../../../features/sign-in/sign-in-screen"

export default async function Page({ searchParams }: PageProps<"/sign-in">) {
  const next = signInDestination(await searchParams)

  return (
    <AccessGate next={next} fallback={<SignInLoading />} contentOnError>
      <SignInEntry next={next} />
    </AccessGate>
  )
}
