import { toast } from "@meujogo/ui/components/ui/sonner"
import { QueryClient, queryOptions } from "@tanstack/react-query"
import { deviceMoment, received } from "../../../lib/device-clock"
import { createMemoryCommandQueue } from "../adapters/memory-command-queue"
import { createSimulationMatchGateway, SIMULATION_ASSISTS_ENABLED } from "../adapters/simulation-match-gateway"
import { simulationTeams } from "../adapters/simulation-teams"
import { createMatchCommands } from "../application/create-match-commands"
import { tellFailure } from "./failure-notice"
import { tellRejection } from "./queue-notices"

export type Simulation = ReturnType<typeof openSimulation>

const DURATION_MIN = 10

/**
 * A match with everything that it needs to be played. Its cache is not the one of the app, so nothing in it can be
 * taken for something of the group, and it is gone with the screen, which is the only one to hold it.
 */
export function openSimulation() {
  const newId = () => crypto.randomUUID()
  // Without a time to be thrown away, which would leave a timer behind.
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
  const gateway = createSimulationMatchGateway({
    teams: simulationTeams(newId),
    durationMin: DURATION_MIN,
    now: deviceMoment,
    newId,
    receive: received,
  })
  const query = queryOptions({
    queryKey: ["simulation"],
    queryFn: () => gateway.read(),
    initialData: gateway.read(),
    networkMode: "always",
    refetchOnMount: false,
    // The clock of the screen can stop while the device sleeps.
    refetchOnWindowFocus: "always",
  })
  const { queryKey } = query
  const readMatch = () => queryClient.getQueryData(queryKey) ?? null

  const notices: (string | number)[] = []

  const commands = createMatchCommands({
    gateway,
    queue: createMemoryCommandQueue(),
    now: deviceMoment,
    newId,
    readServer: () => {
      const match = readMatch()
      return match && { match, assistsEnabled: SIMULATION_ASSISTS_ENABLED }
    },
    storeMatch: async (match) => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, match)
    },
    onFailure: (failure) => {
      const match = readMatch()
      const notice = match && tellFailure(match, failure)
      if (notice !== null) notices.push(notice)
    },
    // Nothing here depends on a network, a storage or an account.
    reread: async () => null,
    canSend: () => true,
    onNotKept: () => {},
    onRejected: async (rejection) => {
      notices.push(tellRejection(readMatch(), rejection))
      return true
    },
    onStopped: () => {},
    onEmptied: () => {},
  })

  return { queryClient, query, commands, close: () => notices.forEach((notice) => toast.dismiss(notice)) }
}
