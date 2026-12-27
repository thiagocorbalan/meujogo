export function invitePath(token: string): string {
  return `/invite/${encodeURIComponent(token)}`
}

export function inviteRulesPath(token: string): string {
  return `${invitePath(token)}/rules`
}

/** The group goes along because the link can be replaced while the person waits. */
export function invitePendingPath(token: string, groupId: string): string {
  return `${invitePath(token)}/pending?group=${encodeURIComponent(groupId)}`
}

const INVITE_START = /^\/invite\/([^/?#]+)(?:\/rules)?\/?(?:[?#]|$)/

/** The token, still encoded, when signing in leads to the start of an invite. The wait for an answer is not one. */
export function inviteTokenOf(path: string | null): string | null {
  return path === null ? null : (INVITE_START.exec(path)?.[1] ?? null)
}
