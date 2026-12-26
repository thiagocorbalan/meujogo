import { AccessGate } from "../../features/access/access-gate"
import { safeNextPath } from "../../features/access/safe-next-path"
import { SignInLoading, SignInScreen } from "../../features/sign-in/sign-in-screen"

export default async function Page({ searchParams }: PageProps<"/sign-in">) {
  const next = safeNextPath((await searchParams).next)

  return (
    <AccessGate next={next} fallback={<SignInLoading />} contentOnError>
      <SignInScreen next={next} />
    </AccessGate>
  )
}
