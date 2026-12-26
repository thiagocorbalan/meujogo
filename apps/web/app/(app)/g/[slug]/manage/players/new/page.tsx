"use client"

import { GroupScreen } from "../../../../../../../features/players/group-screen"
import { PlayersBatchScreen } from "../../../../../../../features/players/players-batch-screen"

export default function Page() {
  return <GroupScreen>{(group) => <PlayersBatchScreen group={group} />}</GroupScreen>
}
