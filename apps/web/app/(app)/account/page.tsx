import { SignOutButton } from "../../../features/access/sign-out-button"
import { UpcomingScreen } from "../../../features/group-shell/upcoming-screen"

export default function Page() {
  return <UpcomingScreen title="Minha conta" parentPath="/" action={<SignOutButton />} />
}
