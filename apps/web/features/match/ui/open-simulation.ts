import { QueryClient, queryOptions } from "@tanstack/react-query"
import { deviceMoment, received } from "../../../lib/device-clock"
import { createSimulationMatchGateway } from "../adapters/simulation-match-gateway"
import { simulationTeams } from "../adapters/simulation-teams"
import { createMatchCommands } from "../application/create-match-commands"
import { dismissFailure, tellFailure } from "./failure-notice"

export type Simulation = ReturnType<typeof openSimulation>

export const SIMULATION_ASSISTS_ENABLED = true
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
    assistsEnabled: SIMULATION_ASSISTS_ENABLED,
    now: () => Date.now(),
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

  const commands = createMatchCommands({
    gateway,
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
      if (match) tellFailure(match, failure)
    },
    onForgotten: dismissFailure,
  })

  return { queryClient, query, commands, close: () => commands.getSnapshot().failures.forEach(commands.forget) }
}
