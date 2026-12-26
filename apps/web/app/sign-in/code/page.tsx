import { AccessGate } from "../../../features/access/access-gate"
import { safeNextPath } from "../../../features/access/safe-next-path"
import { CodeScreen } from "../../../features/sign-in/code-screen"
import { SignInLoading } from "../../../features/sign-in/sign-in-screen"

export default async function Page({ searchParams }: PageProps<"/sign-in/code">) {
  const next = safeNextPath((await searchParams).next)

  return (
    <AccessGate next={next} fallback={<SignInLoading />} contentOnError>
      <CodeScreen next={next} />
    </AccessGate>
  )
}
