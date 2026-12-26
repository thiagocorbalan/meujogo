"use client"

import { GroupScreen } from "../../../../../../features/players/group-screen"
import { PlayersScreen } from "../../../../../../features/players/players-screen"

export default function Page() {
  return <GroupScreen>{(group) => <PlayersScreen group={group} />}</GroupScreen>
}
