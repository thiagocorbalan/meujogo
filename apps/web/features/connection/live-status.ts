/** `offline` once the API could not be reached, and `closed` when nothing else is tried. */
export type LostChannel = "reconnecting" | "offline" | "closed"

/** How the channel that keeps a session up to date is. */
export type LiveStatus = "connected" | LostChannel
