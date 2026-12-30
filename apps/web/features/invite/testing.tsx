import {
  inviteOptionsSchema,
  type ClaimablePlayer,
  type InvitedGroup,
  type InviteOptions,
  type JoinGroupRequest,
} from "@meujogo/shared"
import { Toaster } from "@meujogo/ui/components/ui/sonner"
import { QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { expect, vi } from "vitest"
import { createQueryClient } from "../../lib/query-client"
import { AccessGate } from "../access/access-gate"
import { groupsAs, RACHA, SESSION } from "../group-shell/testing"
import { refusal, stubApi } from "../players/test-support"
import { InviteFlowProvider } from "./invite-flow"
import { InvitePendingScreen } from "./invite-pending-screen"
import { InviteRulesScreen } from "./invite-rules-screen"
import { InviteScreen } from "./invite-screen"
import { useAddress } from "./navigation-testing"

export const TOKEN = "k3VtQm8ZxR0aYpL6wNfJ2sHcTbE9uGdXoI1vKqWzM4A"
export const INVITE = `/invite/${TOKEN}`
export const [GROUP] = groupsAs("player") as [ReturnType<typeof groupsAs>[number]]
export const WAIT = `${INVITE}/pending?group=${GROUP.id}`
export const INVITED: InvitedGroup = { name: GROUP.name, emblemUrl: null, accentColor: "#2F6FD6" }

export const OPTIONS = `GET /invites/${TOKEN}/options`
export const GROUP_OF_LINK = `GET /invites/${TOKEN}`
export const JOIN = `POST /invites/${TOKEN}/join`
export const REQUESTS = "GET /me/join-requests"

export const DUDU: ClaimablePlayer = {
  id: "11111111-1111-4111-8111-000000000001",
  name: "Eduardo Lima",
  nickname: "Dudu",
  position: "outfield",
  avatarUrl: null,
}
export const MARCAO: ClaimablePlayer = {
  id: "11111111-1111-4111-8111-000000000002",
  name: "Marcão",
  nickname: null,
  position: "goalkeeper",
  avatarUrl: null,
}

type Rules = { contentMd: string; version: number }
export const RULES: Rules = { contentMd: "Chegar cedo.", version: 3 }

export const visitor = (rules: Rules | null = null, players = [DUDU, MARCAO]): InviteOptions =>
  inviteOptionsSchema.parse({ situation: "visitor", group: INVITED, players, rules })
export const memberWithoutPlayer: InviteOptions = {
  situation: "member_without_player",
  group: INVITED,
  players: [DUDU, MARCAO],
}
export const member: InviteOptions = { situation: "member", group: INVITED, slug: RACHA }
export const pending: InviteOptions = { situation: "pending", group: INVITED, groupId: GROUP.id }

export const expired = () => refusal(410, "invite_expired", "Convite expirado, peça um novo ao organizador")
export const unavailable = () => refusal(410, "group_unavailable", "Este grupo está indisponível.")
export const lostAnswer = () => Promise.reject(new TypeError("Failed to fetch"))

const ME = {
  id: "u1",
  name: "Rodrigo Ferraz" as string | null,
  email: SESSION.user.email,
  image: null,
  platformRole: "user",
  twoFactorEnabled: false,
}

export type Handlers = Parameters<typeof stubApi>[0]

type InviteSetup = { address?: string; options?: InviteOptions; name?: string | null; handlers?: Handlers }

/** Opens the app at an address of the invite, signed in and, until the join, in no group. */
export function openInvite({ address = INVITE, options = visitor(), name = ME.name, handlers = {} }: InviteSetup = {}) {
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  vi.stubGlobal("scrollTo", vi.fn())
  window.history.pushState(null, "", address)
  const server = { options, name, groups: [] as ReturnType<typeof groupsAs> }
  const api = stubApi({
    [OPTIONS]: () => Response.json(server.options),
    [GROUP_OF_LINK]: () => Response.json(INVITED),
    "GET /me": () => Response.json({ ...ME, name: server.name }),
    "PATCH /me": ({ body }) => {
      server.name = (body as { name: string }).name
      return Response.json({ ...ME, name: server.name })
    },
    "GET /groups": () => Response.json({ groups: server.groups }),
    [REQUESTS]: () => Response.json({ requests: [] }),
    [JOIN]: () => {
      server.groups = [GROUP]
      server.options = member
      return Response.json({ status: "active", slug: RACHA })
    },
    ...handlers,
  })
  const queryClient = createQueryClient()
  const app = (key: string) => (
    <QueryClientProvider key={key} client={key === "first" ? queryClient : createQueryClient()}>
      <AccessGate>
        <InviteFlowProvider>
          <Screen />
        </InviteFlowProvider>
      </AccessGate>
      <Toaster />
    </QueryClientProvider>
  )
  const { rerender } = render(app("first"))
  return { api, server, queryClient, reload: () => rerender(app("reloaded")) }
}

function Screen() {
  const url = new URL(useAddress(), window.location.origin)
  if (url.pathname === INVITE) return <InviteScreen token={TOKEN} />
  if (url.pathname === `${INVITE}/rules`) return <InviteRulesScreen token={TOKEN} />
  if (url.pathname === `${INVITE}/pending`) {
    return <InvitePendingScreen token={TOKEN} groupId={url.searchParams.get("group")} />
  }
  return <p>Outra tela</p>
}

export const address = () => window.location.pathname + window.location.search
export const waitForAddress = (path: string) => waitFor(() => expect(address()).toBe(path))

export const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name })
export const row = (name: string) => screen.findByRole("button", { name: new RegExp(`^${name}`) })
/** What the sheet of the choice shows. */
export const sheet = async (name: string) => within(await screen.findByRole("dialog", { name }))

export async function choosePlayer(name: string) {
  fireEvent.click(await row(name))
  fireEvent.click((await sheet(name)).getByRole("button", { name: "Sou eu, continuar" }))
}

export async function openRules() {
  await choosePlayer("Dudu")
  await screen.findByRole("button", { name: "Li e concordo" })
}

export const joins = (api: ReturnType<typeof stubApi>) =>
  api
    .writes()
    .filter(({ route }) => route === JOIN)
    .map(({ body }) => body as JoinGroupRequest)
