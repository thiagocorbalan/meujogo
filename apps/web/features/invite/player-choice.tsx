import { useState } from "react"
import type { ClaimablePlayer, PlayerPosition } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { errorText } from "../../lib/api-client"
import { displayName } from "../players/player-names"
import { ChoiceSheet, playerDetail, type Candidate } from "./choice-sheet"
import { useInviteFlow, type Choice } from "./invite-flow"
import { inviteRulesPath } from "./invite-paths"
import { codeOf, inviteOptionsQuery, isJoining, type OpenOptions, type useJoin } from "./invite-queries"

type PlayerChoiceProps = { token: string; options: OpenOptions; join: ReturnType<typeof useJoin> }

export function PlayerChoice({ token, options, join }: PlayerChoiceProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { choice, setChoice } = useInviteFlow()
  /** Stays while the sheet closes. */
  const [candidate, setCandidate] = useState<Candidate>({ kind: "new" })
  const [isAsking, setIsAsking] = useState(false)
  const chosen = isAsking ? candidate : choice
  const { players } = options

  function ask(next: Candidate) {
    join.reset()
    setCandidate(next)
    setIsAsking(true)
  }

  function confirm(confirmed: Choice) {
    if (!isAsking || isJoining(queryClient, token)) return
    if (options.situation === "visitor" && options.rules) return readRules(confirmed)
    join.mutate(
      { choice: confirmed },
      {
        onError: (error) => {
          const code = codeOf(error)
          if (code === "player_already_claimed") {
            setIsAsking(false)
            toast.error(errorText(error))
          }
          const latest = queryClient.getQueryData(inviteOptionsQuery(token).queryKey)
          const hasRulesNow = latest?.situation === "visitor" && latest.rules !== null
          if (code === "rules_changed" && hasRulesNow) readRules(confirmed)
        },
      }
    )
  }

  function readRules(confirmed: Choice) {
    setChoice(confirmed)
    setIsAsking(false)
    router.push(inviteRulesPath(token))
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <h2 className="font-display text-base font-semibold text-ink">Qual desses é você?</h2>
        {players.length > 0 ? (
          <p className="text-sm text-muted-foreground">O organizador já cadastrou a turma. Toque no seu nome.</p>
        ) : null}
      </div>
      <ListGroup>
        {players.map((player) => (
          <ListRow
            key={player.id}
            height="tall"
            start={<PlayerAvatar initials={initialsOf(player.name)} photo={player.avatarUrl ?? undefined} />}
            title={displayName(player)}
            meta={playerDetail(player)}
            selected={isPlayer(chosen, player)}
            onClick={() => ask({ kind: "existing", player })}
          />
        ))}
        <ListRow
          height="tall"
          start={
            <span className="flex size-10 items-center justify-center rounded-full bg-tint-10 text-ink">
              <Icon path={iconPath("add")} className="size-5" />
            </span>
          }
          title="Sou novo"
          meta="Ainda não estou na lista"
          selected={chosen?.kind === "new"}
          onClick={() => ask({ kind: "new" })}
        />
      </ListGroup>
      <ChoiceSheet
        candidate={candidate}
        initialPosition={initialPositionOf(choice)}
        isOpen={isAsking}
        isSending={join.isPending}
        error={isAsking ? join.error : null}
        onClose={() => setIsAsking(false)}
        onConfirm={confirm}
      />
    </section>
  )
}

function isPlayer(chosen: Candidate | Choice | null, { id }: ClaimablePlayer): boolean {
  if (chosen?.kind !== "existing") return false
  return ("player" in chosen ? chosen.player.id : chosen.playerId) === id
}

function initialPositionOf(choice: Choice | null): PlayerPosition | undefined {
  return choice?.kind === "new" ? choice.position : undefined
}
