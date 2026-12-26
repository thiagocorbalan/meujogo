import { AccessGate } from "../../features/access/access-gate"
import { safeNextPath } from "../../features/access/safe-next-path"
import { failureFromUrl } from "../../features/sign-in/sign-in-errors"
import { SignInLoading, SignInScreen } from "../../features/sign-in/sign-in-screen"

export default async function Page({ searchParams }: PageProps<"/sign-in">) {
  const query = await searchParams
  const next = safeNextPath(query.next)

  return (
    <AccessGate next={next} fallback={<SignInLoading />} contentOnError>
      <SignInScreen next={next} initialFailure={failureFromUrl(query.error)} />
    </AccessGate>
  )
}
